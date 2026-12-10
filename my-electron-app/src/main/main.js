const { app, BrowserWindow, ipcMain } = require('electron')
const { spawn } = require('child_process')
const path = require('node:path')
const db = require('./database')
const projectRoot = path.join(__dirname, '..', '..')
const pagesPath = path.join(__dirname, '..', 'renderer', 'pages')
const preferencesPath = path.join(app.getPath('userData'), 'prefs.json')
const recommenderPath = app.isPackaged
  ? path.join(process.resourcesPath, 'recommendation_engine', 'recommender.py')
  : path.join(projectRoot, 'recommendation_engine', 'recommender.py')
const crawlerPath = app.isPackaged
  ? path.join(process.resourcesPath, 'data_acquisition', 'yemeksepeti_crawler.py')
  : path.join(projectRoot, 'data_acquisition', 'yemeksepeti_crawler.py')
const pythonPath = path.join(projectRoot, '.venv', 'bin', 'python')

const fs = require('fs');
const { stdout } = require('node:process')
const { run } = require('node:test')

if (!app.isPackaged) {
  require('electron-reload')(projectRoot);
}



function runPython(meals, history, declined, preferences) {
  return new Promise((resolve, reject) => {

    const python = spawn(pythonPath, [recommenderPath]);

    let output = '';
    let erroroutput = '';

    python.stdin.on('error', (error) => {
      console.error(`Error with stdin: ${error}`);
      reject(error);
    })


    python.stdout.on('data', (data) => {
      output += data.toString();
    });

    python.stderr.on('data', (data) => {
      erroroutput += data.toString();
      console.error(`Python stderr: ${data}`);
    });

    python.on('error', (error) => {
      reject(error);
    });

    python.on('close', (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(`Python exited with code ${code}:\n${erroroutput}`))
      }
    });

    python.stdin.write(JSON.stringify({ 
      meals: meals, 
      history: history, 
      declined: declined, 
      preferences: preferences }));
    
    python.stdin.end();

  });
}

function handlePreviewMenu(url){
  return new Promise((resolve, reject) => {
    const python = spawn(pythonPath, [crawlerPath]);

    let output = '';
    let erroroutput = '';

    python.stdin.on('error', (error) => {
      console.error(`Error with stdin: ${error}`);
      reject(error);
    })


    python.stdout.on('data', (data) => {
      output += data.toString();
    });

    python.stderr.on('data', (data) => {
      erroroutput += data.toString();
      console.error(`Python stderr: ${data}`);
    });

    python.on('error', (error) => {
      reject(error);
    });

    python.on('close', (code) => {
      if (code === 0) {
        try {
          resolve(JSON.parse(output));
        } catch(error) {
          reject(error);
        }
      } else {
        reject(new Error(`Python exited with code ${code}:\n${erroroutput}`))
      }
    });

    python.stdin.write(JSON.stringify({ url }));
      
    python.stdin.end();
  })
  

}

function handleAddHistory(mealId, rating = null) {
  const query = db.prepare(`
        INSERT INTO meal_history (meal_id, eaten_at, user_rating)
        VALUES (?, ?, ?)
    `);

  return query.run(
    mealId,
    new Date().toISOString(),
    rating
  );
}

async function handleGetRecommendation() {

  const meals = handleGetMeals();
  const history = handleRetrieveMealHistory();
  const declined = handleDeclinedHistory();
  const preferences = handleLoadPreferences();

  const result = await runPython(meals, history, declined, preferences);

  try{
    const recommendation = JSON.parse(result);
    if(recommendation === null){
      return null;
    }else if (typeof(recommendation) === 'object'
                && Number.isInteger(recommendation.meal_id)
                && typeof recommendation.name === 'string'
                && recommendation.name.trim().length > 0){
      return recommendation;
    }else{
      throw new TypeError('Invalid recommendation format');
    }
    
  } catch (error) {
    console.error("Invalid recommendation output: ", error);
    throw error;
  }
}

function handleGetMeals() {
  const query = db.prepare(`SELECT
                                m.*,
                                r.name AS restaurant_name,
                                r.cuisine,
                                r.rating,
                                r.delivery_time_min,
                                GROUP_CONCAT(t.name) AS tags
                            FROM meals m
                            JOIN restaurants r
                                ON m.restaurant_id = r.restaurant_id
                            LEFT JOIN meal_tags mt
                                ON m.meal_id = mt.meal_id
                            LEFT JOIN tags t
                                ON mt.tag_id = t.tag_id
                            WHERE m.is_available = 1
                            GROUP BY m.meal_id;
           `);

  return query.all();
}

function handleDecline(mealId, reason) {
  const query = db.prepare(`
        INSERT INTO declined_meals (meal_id, declined_at, reason)
        VALUES (?, ?, ?)
    `);

  return query.run(
    mealId,
    new Date().toISOString(),
    reason
  );
}

function handleRetrieveMealHistory() {
  const query = db.prepare(`
    SELECT
        h.history_id,
        h.meal_id,
        h.eaten_at,
        h.user_rating,
        m.name AS meal_name,
        r.name AS restaurant_name
    FROM meal_history h
    JOIN meals m
        ON h.meal_id = m.meal_id
    JOIN restaurants r
        ON m.restaurant_id = r.restaurant_id
    ORDER BY h.eaten_at DESC;
  `);

  return query.all();
}

function handleDeclinedHistory() {
  const query = db.prepare(`
      SELECT 
        d.decline_id,
        d.meal_id,
        d.declined_at,
        d.reason
      FROM declined_meals d
      ORDER BY d.declined_at DESC;
    `);

  return query.all();
}

function handleUpdateRating(historyId, rating) {
  const query = db.prepare(`
        UPDATE meal_history
        SET user_rating = ?
        WHERE history_id = ?
    `);

  return query.run(rating, historyId);
}

function handleGetCuisines() {
  const query = db.prepare(`
        SELECT DISTINCT cuisine
        FROM restaurants
        WHERE cuisine IS NOT NULL
        ORDER BY cuisine
    `);

  return query.all();
}

function handleGetRestaurants() {
  const query = db.prepare(`
        SELECT name
        FROM restaurants
    `);
  return query.all();
}

function handleGetTags() {
  const query = db.prepare(`
        SELECT name
        FROM tags
    `);
  return query.all();
}

function handleSavePreferences(preferences) {

  function checkArray(array) {
    if (!Array.isArray(array) ||
      !array.every(item => typeof item === 'string')) {
      return false;
    }
    return true;
  }

  if (preferences === null || typeof (preferences) !== 'object' || Array.isArray(preferences)) {
    return { success: false };
  }

  if (preferences['max_price'] !== null &&
    (!Number.isFinite(preferences['max_price']) || preferences['max_price'] < 0)) {
    return { success: false };
  }

  if (preferences['min_restaurant_rating'] !== null &&
    (!Number.isFinite(preferences['min_restaurant_rating']) || preferences['min_restaurant_rating'] > 5 || preferences['min_restaurant_rating'] < 0)
  ) {
    return { success: false };
  }

  if (!checkArray(preferences['allowed_cuisine']) ||
    !checkArray(preferences['banned_restaurants']) ||
    !checkArray(preferences['excluded_tags']) ||
    !checkArray(preferences['favourite_tags'])) {
    return { success: false };
  }

  fs.writeFileSync(
    preferencesPath,
    JSON.stringify(preferences, null, 2),
    'utf8'
  );
  return { success: true };
}

function handleLoadPreferences() {
  if (!fs.existsSync(preferencesPath)) {
  }
  const json = fs.readFileSync(
    preferencesPath,
    'utf8'
  )
  return JSON.parse(json)
}

function handleSaveMenu(menuData){
  const query1 = db.prepare(`
        SELECT restaurant_id
        FROM restaurants
        WHERE name = ?;
    `);

  const query2 = db.prepare(`
          INSERT INTO restaurants (source, name, rating)
          VALUES (?, ?, ?)
      `);

  const query6 = db.prepare(`
          SELECT rating
          FROM restaurants
          WHERE restaurant_id = ?;
    `)

  const query7 = db.prepare(`
          UPDATE restaurants
          SET rating = ?
          WHERE restaurant_id = ?;
    `)

  const query3 = db.prepare(`
        SELECT meal_id
        FROM meals
        WHERE restaurant_id = ? and name = ? and category = ?;
    `);

  const query4 = db.prepare(`
          INSERT INTO meals (
            restaurant_id,
            source,
            name,
            description,
            price,
            category,
            is_available,
            last_seen_import_id
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?);
        `);

  const query5 = db.prepare(`
        UPDATE meals
        SET description = ?, price = ?, is_available=?, last_seen_import_id = ?
        WHERE meal_id = ?;
    `);

  const query8 = db.prepare(`
        INSERT INTO import_batches (restaurant_id, status)
        VALUES (?, ?);
    `);

  const query9 = db.prepare(`
        UPDATE import_batches
        SET status = 'completed'
        WHERE import_id = ?;
    `);

  const query10 = db.prepare(`
        UPDATE import_batches
        SET status = 'failed'
        WHERE import_id = ?;
    `);

  const query11 = db.prepare(`
        UPDATE meals
        SET is_available = 0
        WHERE restaurant_id = ? AND (
          last_seen_import_id != ? OR
          last_seen_import_id IS NULL
        );
    `);


  const lookupResult = query1.get(menuData.restaurant_name);
  let restaurantId;
  let created = 0;
  let updated = 0;

  if(lookupResult === undefined){
    const result = query2.run('yemeksepeti', menuData.restaurant_name, menuData.restaurant_rating);
    restaurantId = result.lastInsertRowid;
  }else{
    restaurantId = lookupResult.restaurant_id;
  }
    
  const batchImportResult = query8.run(restaurantId, 'in_progress');
  const importId = batchImportResult.lastInsertRowid;

  const saveMenuTransaction = db.transaction(() => {

    if (!Array.isArray(menuData.menu) || menuData.menu.length === 0) {
      throw new Error('Invalid or empty menu');
    }

    const ratingCheck = query6.get(restaurantId);

    if(ratingCheck === null || ratingCheck?.rating !== menuData.restaurant_rating){
      query7.run(menuData.restaurant_rating, restaurantId);
    }

    menuData.menu.forEach(element => {
        let category = element.category_name;
        element.products.forEach(product => {
          const productLookupResult = query3.get(restaurantId, product.name, category);
          if(productLookupResult === undefined){
            created++;
            query4.run(restaurantId,
                    'yemeksepeti',
                    product.name,
                    product.description ?? null,
                    product.price,
                    category,
                    product.is_available ? 1 : 0,
                    importId
            )
          
          }else{
            updated++;
            query5.run(product.description ?? null,
                      product.price,
                      product.is_available ? 1 : 0,
                      importId,
                      productLookupResult.meal_id
            )
          }
          
        });
      }); 

      query9.run(importId);

      query11.run(restaurantId, importId);

      return {
        created,
        updated, 
        restaurant_name: menuData.restaurant_name
      };
    
  })

  
  try{
      const result = saveMenuTransaction();
      console.log(result);
      return result;
  } catch (error) {
      query10.run(importId);
      console.error('Menu import failed:', error);
      throw error;
  }
  
}

const createWindow = () => {
  const win = new BrowserWindow({
    width: 673,
    height: 408,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      devTools: true
    }
  })

  win.loadFile(path.join(pagesPath, 'import.html'))
}

ipcMain.on('minimize-window', (event) => {
  BrowserWindow.fromWebContents(event.sender)?.minimize()
})

ipcMain.on('close-window', (event) => {
  BrowserWindow.fromWebContents(event.sender)?.close()
})

ipcMain.handle('database:getMeals', handleGetMeals)

ipcMain.handle('recommender:getRecommendation', handleGetRecommendation)

ipcMain.handle('history:add', (event, mealId, rating) => {
  handleAddHistory(mealId, rating);
})

ipcMain.handle('history:retrieve', handleRetrieveMealHistory)

ipcMain.handle('history:decline', (event, mealId, reason) => {
  handleDecline(mealId, reason);
})

ipcMain.handle('history:updateRating', (event, historyId, rating) => {
  return handleUpdateRating(historyId, rating);
});

ipcMain.handle('database:savePreferences', (event, preferences) => {
  return handleSavePreferences(preferences);
})

ipcMain.handle('database:loadPreferences', handleLoadPreferences);

ipcMain.handle('history:declinedHistory', handleDeclinedHistory);

ipcMain.handle('database:getCuisines', handleGetCuisines);

ipcMain.handle('database:getRestaurants', handleGetRestaurants);

ipcMain.handle('database:getTags', handleGetTags);

ipcMain.handle('import:previewMenu', (event, url) => {
  return handlePreviewMenu(url);
});

ipcMain.handle('import:saveMenu', (event, menuData) =>{
  return handleSaveMenu(menuData);
});

app.whenReady().then(() => {


  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})