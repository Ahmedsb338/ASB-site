import { bridgeNavigation, replaceUrlPreservingState } from './core.mjs';

(() => {
  const navigation = bridgeNavigation(location.href);
  if (navigation.cleanedUrl) replaceUrlPreservingState(history, navigation.cleanedUrl);
  const token = navigation.token;
  const valid = /^[0-9a-f]{64}$/.test(token);
  const open = document.getElementById('open');
  const web = document.getElementById('web');
  if (!valid) {
    open.style.display = 'none';
    if (web) web.style.display = 'none';
    document.getElementById('msg').textContent = 'الرابط غير صالح · Invalid link';
    return;
  }
  open.addEventListener('click', (event) => {
    event.preventDefault();
    location.assign(navigation.deepLink);
  });
  if (web) web.addEventListener('click', (event) => {
    event.preventDefault();
    location.assign(navigation.webUrl);
  });
})();
