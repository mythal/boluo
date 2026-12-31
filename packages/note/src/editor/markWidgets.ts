import { WidgetType } from '@codemirror/view';

const BULLETS = ['•', '◦', '▪'];

export class BulletWidget extends WidgetType {
  constructor(private readonly depth: number) {
    super();
  }

  override eq(other: BulletWidget): boolean {
    return other.depth === this.depth;
  }

  toDOM(): HTMLElement {
    const bullet = document.createElement('span');
    bullet.textContent = BULLETS[this.depth % BULLETS.length]!;
    return bullet;
  }
}

const EXTERNAL_LINK_ICON =
  '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

/** Opens the link even while editing, where a click on the text moves the caret. */
export class OpenLinkWidget extends WidgetType {
  constructor(private readonly href: string) {
    super();
  }

  override eq(other: OpenLinkWidget): boolean {
    return other.href === this.href;
  }

  toDOM(): HTMLElement {
    const link = document.createElement('a');
    link.href = this.href;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.title = this.href;
    link.tabIndex = -1;
    link.className = 'note-open-link';
    link.innerHTML = EXTERNAL_LINK_ICON;
    return link;
  }
}
