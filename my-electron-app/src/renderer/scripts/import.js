
const previewButton = document.getElementById('previewButton');
const restaurantUrl = document.getElementById('restaurantUrl');

previewButton.addEventListener('click', async () => {
    const url = restaurantUrl.value;

    const menuData = await window.importAPI.previewMenu(url);

    sessionStorage.setItem('menuData', JSON.stringify(menuData));

    window.location.href = 'import_preview.html';


});