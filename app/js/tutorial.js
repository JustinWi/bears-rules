export function fieldTutorial(field, storage) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('class', 'field-hint');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = `<g><path class="hint-trail"/><circle class="hint-pulse" r="17"/>
    <g class="hint-hand"><use href="#i-hand" x="-16" y="-4" width="48" height="48"/></g></g>`;
  field.append(node);
  const origin = node.firstElementChild, trail = node.querySelector('path');
  const seen = new Set(['run','pass','defense','grab'].filter(name => storage.getItem('bears.tip.' + name) === '1'));
  let action;
  function hide() {
    action = null;
    node.classList.remove('show');
  }
  return {
    get action() { return action; },
    show(name) {
      hide();
      if (seen.has(name)) return;
      action = name;
      node.classList.toggle('drag', name === 'run' || name === 'defense' || name === 'grab');
      node.classList.toggle('grip', name === 'grab');
      node.classList.add('show');
    },
    position(x, y, endX = x, endY = y) {
      origin.setAttribute('transform', `translate(${x} ${y})`);
      const dx = endX - x, dy = endY - y;
      node.style.setProperty('--slide-x', dx + 'px');
      node.style.setProperty('--slide-y', dy + 'px');
      trail.setAttribute('d', `M0 0l${dx} ${dy}`);
    },
    hide,
    complete(name) {
      if (action === name) hide();
      if (seen.has(name)) return;
      seen.add(name);
      storage.setItem('bears.tip.' + name, '1');
    },
  };
}
