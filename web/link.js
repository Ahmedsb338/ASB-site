(() => {
  const token = new URLSearchParams(location.search).get('token') || '';
  const valid = /^[0-9a-f]{64}$/.test(token);
  const code = document.getElementById('code');
  const open = document.getElementById('open');
  if (!valid) {
    code.textContent = '';
    open.style.display = 'none';
    document.getElementById('msg').textContent = 'الرابط غير صالح · Invalid link';
    return;
  }
  code.textContent = token;
  const route = location.pathname.includes('reset-password') ? 'reset-password' : 'accept-invite';
  open.href = `asbworkforce://auth/${route}?token=${encodeURIComponent(token)}`;
})();
