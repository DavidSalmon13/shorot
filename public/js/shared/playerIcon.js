/**
 * Fallback avatar for players without a sticker: a stable animal icon hashed from
 * their name. Shared by the lobby roster (main.js) and the Bluff table seats.
 */
import { ICON } from './icons.js';

const PLAYER_ICONS = [ICON.fox, ICON.panda, ICON.frog, ICON.monkey, ICON.tiger, ICON.koala, ICON.pig, ICON.octopus, ICON.lion, ICON.cow, ICON.rabbit, ICON.bear, ICON.chicken, ICON.unicorn, ICON.turtle, ICON.owl, ICON.bee, ICON.whale, ICON.butterfly, ICON.wolf];

export function iconForName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PLAYER_ICONS[hash % PLAYER_ICONS.length];
}
