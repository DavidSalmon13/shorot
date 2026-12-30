/**
 * The Store catalog: every buyable item, its price, the equip slots, and the cooldown
 * config for consumable actions. Definitions live here in code (the server/badges.js
 * pattern); the database only records who owns what (store_inventory) and what's equipped
 * (users.equipped_*). Item `id`s and equip variant keys are stable and must NEVER be
 * renamed once shipped - they're the values stored in store_inventory.item_id and the
 * equipped_* columns.
 *
 * Nothing here touches gameplay: every item is cosmetic or a transient visual gag. See
 * docs/specs/store-specs.md for the player-facing catalog and
 * docs/plans/store-implementation-plan.md for the design.
 */

// Anti-abuse timings for consumable actions, all in ms (see store-specs.md "Cooldowns"
// and "Punch-back"). Tunable live-service-style numbers.
const COOLDOWNS = {
  GAG_SLOT_MS: 8500, // how long one gag occupies its target (the longest show, the dishes, ~8.4s); hits on a
  //                     busy player queue behind it and play one after another on every phone
  MAX_QUEUED_GAGS: 4, // at most this many gags playing + waiting on one player (caps pile-ons)
  PUNCHBACK_WINDOW_MS: 5000, // free retaliation window for a hit target
};

// Equip slots. `column` is the users.* column the choice is stored in; `item` is the
// catalog id that must be owned to use the slot; `variants` are the allowed equip values.
// For single-look cosmetics the item id is itself the only variant.
const EQUIP_SLOTS = {
  frame: { column: 'equipped_frame', item: 'frame.pack', variants: ['gold', 'neon', 'flames', 'crown'] },
  nameColor: { column: 'equipped_name_color', item: 'namecolor.pack', variants: ['lime', 'magenta', 'cyan', 'sunset', 'rainbow'] },
  title: { column: 'equipped_title', item: 'title.pack', variants: ['bluffer', 'high_roller', 'imposter', 'mastermind'] },
  podium: { column: 'equipped_podium', item: 'podium.confetti', variants: ['podium.confetti'] },
  boardSkin: { column: 'equipped_board_skin', item: 'boardskin.midnight', variants: ['boardskin.midnight'] },
  entrance: { column: 'equipped_entrance', item: 'entrance.grand', variants: ['entrance.grand'] },
};

// The 🍑 Spanking gag renders a photo-realistic image/video from a player's uploaded photo,
// which trips app-store mature/sexual-content policies. Set DISABLE_SPANK_GAG=true (e.g. for
// the Google Play build) to drop it from the catalog entirely: it never reaches the client
// store, can't be bought, and getItem('spank') returns null so any lingering use attempt is
// rejected by the existing unknown-item guards. All other gags are unaffected.
const SPANK_DISABLED = String(process.env.DISABLE_SPANK_GAG || '').toLowerCase() === 'true';

const STORE_ITEMS = [
  // Permanent cosmetics - bought once, quantity stays 1, then equipped (equipping is free).
  { id: 'frame.pack', type: 'cosmetic', slot: 'frame', price: 14400, icon: 'avatarFrame', name: 'Avatar Frame Pack', description: 'Frame your face' },
  { id: 'namecolor.pack', type: 'cosmetic', slot: 'nameColor', price: 9600, icon: 'palette', name: 'Name Color & Glow', description: 'Light up your name' },
  { id: 'title.pack', type: 'cosmetic', slot: 'title', price: 7200, icon: 'tag', name: 'Vanity Title', description: 'Wear a title' },
  { id: 'podium.confetti', type: 'cosmetic', slot: 'podium', price: 18000, icon: 'podium', name: "Winner's Podium", description: 'Celebrate your wins' },
  { id: 'entrance.grand', type: 'cosmetic', slot: 'entrance', price: 10800, icon: 'sparkle', name: 'Grand Entrance', description: 'Arrive in style' },
  { id: 'boardskin.midnight', type: 'cosmetic', slot: 'boardSkin', price: 24000, icon: 'night', name: 'Table Skin: Midnight', description: 'Darken your table' },
  { id: 'stickerpack.premium', type: 'cosmetic', price: 12000, icon: 'stickerPack', name: 'Premium Sticker Pack', description: 'Unlock every sticker' },

  // Consumable actions - charges, spent per use, broadcast to the room as a 3-5s gag
  // (public/js/shared/storeFx.js).
  { id: 'taunt', type: 'consumable', target: 'other', price: 10, icon: 'laugh', name: 'Taunt Burst', description: 'Laugh at them' },
  { id: 'fanfare', type: 'consumable', target: 'other', price: 40, icon: 'trumpet', name: 'Loser Fanfare', description: 'Play the sad trombone' },
  { id: 'confetti_bomb', type: 'consumable', target: 'self', price: 50, icon: 'bomb', name: 'Confetti Self-Bomb', description: 'Shower yourself in confetti' },
  { id: 'water_balloon', type: 'consumable', target: 'other', price: 60, icon: 'splash', name: 'Water Balloon', description: 'Soak them' },
  { id: 'tomato', type: 'consumable', target: 'other', price: 80, icon: 'tomato', name: 'Tomato Throw', description: 'Splat them' },
  { id: 'pie', type: 'consumable', target: 'other', price: 90, icon: 'pie', name: 'Pie in the Face', description: 'Cream them' },
  { id: 'glove', type: 'consumable', target: 'other', price: 100, icon: 'glove', name: 'Boxing Glove', description: 'Punch them' },
  { id: 'crown', type: 'consumable', target: 'other', price: 120, icon: 'crown', name: 'Crown a Player', description: 'Crown them' },
  { id: 'lightning', type: 'consumable', target: 'other', price: 150, icon: 'bolt', name: 'Lightning Strike', description: 'Zap them' },
  { id: 'chicken', type: 'consumable', target: 'other', price: 160, icon: 'chicken', name: 'Chicken Chase', description: 'Send them chasing' },
  { id: 'cactus', type: 'consumable', target: 'other', price: 170, icon: 'cactus', name: 'Cactus Seat', description: 'Sit them on a cactus' },
  { id: 'salmon', type: 'consumable', target: 'other', price: 180, icon: 'salmon', name: 'Salmon Slap', description: 'Slap them with a fish' },
  { id: 'him', type: 'consumable', target: 'self', price: 250, icon: 'shades', name: 'I Am Him', description: 'Tell everyone who HIM is' },
  { id: 'aura', type: 'consumable', target: 'self', price: 350, icon: 'galaxy', name: 'Aura Farming', description: 'Farm aura' },
  { id: 'dishes', type: 'consumable', target: 'other', price: 200, icon: 'soap', name: 'Go Do the Dishes!', description: 'Make them scrub' },
  { id: 'spank', type: 'consumable', target: 'other', price: 300, icon: 'peach', name: 'Spanking', description: 'Spank them, three times' },
].filter((i) => !(SPANK_DISABLED && i.id === 'spank'));

const BY_ID = new Map(STORE_ITEMS.map((i) => [i.id, i]));

function getItem(id) {
  return BY_ID.get(id) || null;
}

/** True for a buy-once cosmetic; false for a consumable (and for unknown ids). */
function isPermanent(id) {
  const item = getItem(id);
  return !!item && item.type === 'cosmetic';
}

function slotConfig(slot) {
  return EQUIP_SLOTS[slot] || null;
}

/** The catalog item that must be owned to equip anything in `slot`, or null. */
function itemForSlot(slot) {
  const cfg = slotConfig(slot);
  return cfg ? cfg.item : null;
}

/** The users.* column backing `slot`, or null. Whitelist source for equip's SQL. */
function columnForSlot(slot) {
  const cfg = slotConfig(slot);
  return cfg ? cfg.column : null;
}

/** Whether `value` is an allowed equip choice for `slot`. */
function isValidEquip(slot, value) {
  const cfg = slotConfig(slot);
  return !!cfg && cfg.variants.includes(value);
}

/** The catalog as sent to clients - every field here is already safe to expose. */
function publicCatalog() {
  return STORE_ITEMS.map((i) => ({
    id: i.id,
    type: i.type,
    name: i.name,
    icon: i.icon,
    price: i.price,
    description: i.description,
    slot: i.slot || null,
    variants: i.slot ? EQUIP_SLOTS[i.slot].variants : null,
    target: i.target || null,
  }));
}

module.exports = {
  STORE_ITEMS,
  EQUIP_SLOTS,
  COOLDOWNS,
  getItem,
  isPermanent,
  slotConfig,
  itemForSlot,
  columnForSlot,
  isValidEquip,
  publicCatalog,
};
