// Keyboard only. Translates keys into intent and hands it upward -- it does not
// know what a game state is, so it can never disagree with the rules.

const KEY_TO_DIRECTION = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
};

export function attachInput({ onTurn, onConfirm, onTogglePause }) {
  function handleKeyDown(event) {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;

    const direction = KEY_TO_DIRECTION[event.code];
    if (direction) {
      event.preventDefault(); // otherwise the arrows scroll the page
      onTurn(direction);
      return;
    }

    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      onConfirm();
      return;
    }

    if (event.code === 'KeyP' || event.code === 'Escape') {
      event.preventDefault();
      onTogglePause();
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}
