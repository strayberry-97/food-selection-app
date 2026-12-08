function populate(jsonObj){
    document.getElementById('menu-categories').innerHTML = '';
    let categoryCounter = 0;

    document.getElementById('restaurant-name').innerText = jsonObj.restaurant_name;

    jsonObj.menu.forEach(category => {
        categoryCounter++;
        let categoryContainer = document.createElement('div');
        categoryContainer.classList.add('menu-category');
        let titleElement = document.createElement('div');
        let menuCategoryItems = document.createElement('div');
        menuCategoryItems.classList.add('menu-category-items');


        
        let productCounter = 0;
        category.products.forEach(product => {
            productCounter++;
            let productElement = document.createElement('div');
            productElement.innerText = `${product.name}`;
            productElement.classList.add('menu-category-item');
            let littleSpan = document.createElement('span');
            littleSpan.innerText = `${product.price} TRY`;
            productElement.appendChild(littleSpan);
            menuCategoryItems.appendChild(productElement);
        })
        titleElement.classList.add('title');
        titleElement.innerText = `${category.category_name}`;

        let titleSpan = document.createElement('span');
        titleSpan.innerText = `${productCounter} items`;

        titleElement.appendChild(titleSpan);
        categoryContainer.appendChild(titleElement);

        let line = document.createElement('div');
        line.classList.add('line');

        categoryContainer.appendChild(line);
        categoryContainer.appendChild(menuCategoryItems);
        document.getElementById('menu-categories').appendChild(categoryContainer);
    });

    document.getElementById('subtext').innerText =`${categoryCounter} categories · Menu preview`;
    
}

const menuData = JSON.parse(sessionStorage.getItem('menuData'));

populate(menuData);


const importMenuButton = document.getElementById('importMenuButton');

importMenuButton.addEventListener('click', async () =>{
    const result = await window.importAPI.save(menuData);
    const htmlToAdd = `<div class="popup-overlay" id="popupOverlay">
        <div class="popup" id='popup'>
            <h1>Imported successfully</h1>
            <p>${result.created} added</p>
            <p>${result.updated} updated</p>
            <button id="closePopup">return to the main screen</button>
        </div>
    </div>`

    const window1 = document.getElementById('windowImportPreview');
    window1.insertAdjacentHTML('afterend', htmlToAdd);
    document.getElementById('popupOverlay').classList.add('visible');

    const closePopup = document.getElementById('closePopup');
    closePopup.addEventListener('click', () =>{
        window.location.href = 'index.html';
    })
})