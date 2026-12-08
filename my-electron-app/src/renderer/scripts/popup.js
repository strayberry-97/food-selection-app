const popupOverlay = document.getElementById('popupOverlay');
const openPopup = document.getElementById('openPopup')?
                  document.getElementById('openPopup'):
                  document.getElementById('importMenuButton');
const closePopup = document.getElementById('closePopup');

if (openPopup && popupOverlay) {
    openPopup.addEventListener('click', () => {
        popupOverlay.classList.add('visible');
    });
}

