window.capture.sources().then((sources) => {
  const list = document.getElementById('sources');
  for (const source of sources) {
    const button = document.createElement('button'); button.className = 'source';
    const image = document.createElement('img'); image.src = source.thumbnail; image.alt = '';
    const title = document.createElement('span'); title.textContent = source.name;
    button.append(image, title); button.onclick = () => window.capture.choose(source.id); list.append(button);
  }
  list.querySelector('button')?.focus();
}).catch(() => { document.getElementById('sources').textContent = 'Could not list capture sources. Cancel and try again.'; });
document.getElementById('cancel').onclick = () => window.capture.choose(null);
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.capture.choose(null); });
