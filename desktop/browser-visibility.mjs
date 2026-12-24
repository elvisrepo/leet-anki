/**
 * Decides when the browser pane shows. Workspaces with dockable panes keep Browser in their own
 * saved layout, and Cards starts without it, so neither may change what the other pages show.
 * An open pane does follow from one workspace to the next.
 */
export function browserVisibility(initial = false) {
  let visible = initial, elsewhere = null, workspace = false, token = null, cards = false;
  const enter = () => { elsewhere ??= visible; };
  const leave = () => {
    if (token !== null || cards || elsewhere === null) return false;
    visible = elsewhere; elsewhere = null;
    return true;
  };
  return {
    get visible() { return visible; },
    /** What ordinary pages show; saved for the next launch. */
    get remembered() { return elsewhere ?? visible; },
    set(value) { visible = value; },
    /** A workspace takes over. Returns whether an already open pane should come along. */
    dock(next) { enter(); token = next; return elsewhere || workspace; },
    /** Closing the pane inside a workspace also closes the one that came along. */
    docked(opened) { visible = workspace = opened; if (!opened) elsewhere = false; },
    undock() { token = null; return leave(); },
    page(pathname) {
      const next = pathname === '/cards' || pathname === '/cards/';
      if (next === cards) return false;
      cards = next;
      if (!cards) return leave();
      enter(); token = null; visible = false;
      return true;
    },
    /** The last website tab closed. */
    empty() { if (token === null) visible = false; if (elsewhere !== null) elsewhere = false; workspace = false; },
  };
}
