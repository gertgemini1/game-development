/** Ten battlegrounds. Pure data: the level builder turns each into geometry. */
export interface MapDef {
  id: string; name: string; sub: string; indoor: boolean; size: number; seed: number; hdr: string;
  tex: { ground: string; wall: string; floor: string; roof: string; rock: string; metal: string; wood: string };
  light: { sun: number; sunI: number; sunDir: [number, number, number]; sky: number; groundCol: number; hemi: number; env: number; bg: number; exposure: number; fog: number; fogD: number; lamp: number };
  f: { buildings: number; floors: number; caves: number; containers: number; rocks: number; trees: number; walls: number; crates: number; towers: number; catwalks: number; lava: number; jumpPads: number; teleporters: number; center: 'keep' | 'tower' | 'crane' | 'shrine' | 'reactor' | 'none'; props: string[]; rooms?: number; cavey?: boolean };
  weather: 'none' | 'snow' | 'embers' | 'rain' | 'dust' | 'fireflies';
  palette: string;
}

export const MAPS: MapDef[] = [
  {
    id: 'quarry', name: 'Quarry Fortress', sub: 'A stone keep above terraced quarry pits and a mine beneath.', indoor: false, size: 300, seed: 7, hdr: 'kloofendal_48d_partly_cloudy_puresky',
    tex: { ground: 'rocky_terrain_02', wall: 'castle_brick_07', floor: 'stone_floor', roof: 'clay_roof_tiles', rock: 'rock_wall_10', metal: 'rusty_metal_04', wood: 'old_wood_floor' },
    light: { sun: 0xfff1dc, sunI: 2.6, sunDir: [60, 90, 40], sky: 0xbfd6ff, groundCol: 0x5a4a38, hemi: 0.45, env: 0.6, bg: 0.55, exposure: 0.9, fog: 0xb8c6d0, fogD: 0.0042, lamp: 0xffb35c },
    f: { buildings: 7, floors: 3, caves: 3, containers: 4, rocks: 40, trees: 30, walls: 30, crates: 26, towers: 4, catwalks: 3, lava: 0, jumpPads: 4, teleporters: 2, center: 'keep', props: ['wooden_crate_01', 'old_military_crate', 'barrel_03', 'wine_barrel_01', 'old_tyre', 'portable_generator'] },
    weather: 'dust', palette: '#c9a46a',
  },
  {
    id: 'depot', name: 'Frozen Depot', sub: 'Snowbound freight yard, warehouses and ice caverns.', indoor: false, size: 320, seed: 19, hdr: 'snow_field_2_puresky',
    tex: { ground: 'snow_02', wall: 'concrete_wall_008', floor: 'hangar_concrete_floor', roof: 'corrugated_iron_02', rock: 'dark_rock', metal: 'corrugated_iron_02', wood: 'wood_planks' },
    light: { sun: 0xf2f6ff, sunI: 2.2, sunDir: [40, 70, -30], sky: 0xd6e6ff, groundCol: 0x8a96a6, hemi: 0.55, env: 0.55, bg: 0.5, exposure: 0.8, fog: 0xd2dde6, fogD: 0.0065, lamp: 0xcfe6ff },
    f: { buildings: 6, floors: 2, caves: 2, containers: 60, rocks: 20, trees: 26, walls: 16, crates: 30, towers: 4, catwalks: 5, lava: 0, jumpPads: 4, teleporters: 2, center: 'crane', props: ['propane_tank', 'metal_jerrycan', 'concrete_road_barrier', 'covered_car', 'flood_lights', 'metal_trash_can'] },
    weather: 'snow', palette: '#a9c8e8',
  },
  {
    id: 'ember', name: 'Ember Wastes', sub: 'Lava rivers through scorched ruins under a burning sky.', indoor: false, size: 290, seed: 31, hdr: 'the_sky_is_on_fire',
    tex: { ground: 'burned_ground_01', wall: 'volcanic_rock_tiles', floor: 'dark_rock', roof: 'rusty_metal_04', rock: 'dark_rock', metal: 'rusty_metal_04', wood: 'old_wood_floor' },
    light: { sun: 0xffa060, sunI: 2.2, sunDir: [-50, 45, 30], sky: 0xff9a6a, groundCol: 0x3a1a10, hemi: 0.4, env: 0.45, bg: 0.45, exposure: 0.9, fog: 0x5a2a1c, fogD: 0.0075, lamp: 0xff7a2a },
    f: { buildings: 5, floors: 2, caves: 4, containers: 4, rocks: 46, trees: 0, walls: 34, crates: 16, towers: 3, catwalks: 3, lava: 9, jumpPads: 5, teleporters: 3, center: 'shrine', props: ['barrel_03', 'propane_tank', 'old_tyre', 'metal_trash_can'] },
    weather: 'embers', palette: '#ff7a2a',
  },
  {
    id: 'dusk', name: 'Dusk Ruins', sub: 'An overgrown village, forest paths and a crypt under the chapel.', indoor: false, size: 300, seed: 43, hdr: 'qwantani_dusk_2_puresky',
    tex: { ground: 'forest_floor', wall: 'medieval_wall_01', floor: 'mossy_cobblestone', roof: 'clay_roof_tiles', rock: 'rock_wall_10', metal: 'rusty_metal_04', wood: 'old_wood_floor' },
    light: { sun: 0xffbe80, sunI: 2.2, sunDir: [-70, 35, -20], sky: 0xffc8a0, groundCol: 0x2c3420, hemi: 0.45, env: 0.6, bg: 0.5, exposure: 0.95, fog: 0x8a7a78, fogD: 0.006, lamp: 0xffa040 },
    f: { buildings: 10, floors: 2, caves: 2, containers: 0, rocks: 26, trees: 90, walls: 40, crates: 20, towers: 2, catwalks: 1, lava: 0, jumpPads: 3, teleporters: 2, center: 'shrine', props: ['wine_barrel_01', 'wooden_crate_01', 'cardboard_box_01', 'street_lamp_01'] },
    weather: 'fireflies', palette: '#e8a06a',
  },
  {
    id: 'citadel', name: 'Sandstorm Citadel', sub: 'Desert town of sandstone towers, rooftops and mesa tunnels.', indoor: false, size: 310, seed: 57, hdr: 'rosendal_park_sunset_puresky',
    tex: { ground: 'aerial_sand', wall: 'sandstone_blocks_08', floor: 'red_sandstone_tiles', roof: 'red_sandstone_tiles', rock: 'red_sand', metal: 'rusty_metal_04', wood: 'wood_planks' },
    light: { sun: 0xffd8a0, sunI: 2.6, sunDir: [30, 80, 60], sky: 0xffe2b8, groundCol: 0x8a6a40, hemi: 0.5, env: 0.55, bg: 0.5, exposure: 0.85, fog: 0xd8b88a, fogD: 0.0055, lamp: 0xffc070 },
    f: { buildings: 12, floors: 3, caves: 3, containers: 6, rocks: 30, trees: 8, walls: 30, crates: 24, towers: 4, catwalks: 3, lava: 0, jumpPads: 5, teleporters: 2, center: 'tower', props: ['wooden_crate_01', 'metal_jerrycan', 'covered_car', 'old_tyre', 'cardboard_box_01'] },
    weather: 'dust', palette: '#e0b070',
  },
  {
    id: 'docks', name: 'Stormfront Docks', sub: 'Harbour warehouses, gantry cranes and container canyons.', indoor: false, size: 320, seed: 71, hdr: 'wasteland_clouds_puresky',
    tex: { ground: 'asphalt_02', wall: 'precast_concrete_wall', floor: 'hangar_concrete_floor', roof: 'rusty_corrugated_iron', rock: 'rock_ground', metal: 'rusty_corrugated_iron', wood: 'wood_planks' },
    light: { sun: 0xdfe6f0, sunI: 1.8, sunDir: [20, 70, -60], sky: 0xb8c4d0, groundCol: 0x40403c, hemi: 0.55, env: 0.55, bg: 0.45, exposure: 0.95, fog: 0x8a9098, fogD: 0.0065, lamp: 0xffd090 },
    f: { buildings: 7, floors: 3, caves: 0, containers: 80, rocks: 6, trees: 0, walls: 20, crates: 30, towers: 3, catwalks: 6, lava: 0, jumpPads: 4, teleporters: 2, center: 'crane', props: ['concrete_road_barrier', 'metal_jerrycan', 'propane_tank', 'old_tyre', 'flood_lights', 'covered_car', 'metal_trash_can'] },
    weather: 'rain', palette: '#8aa0b8',
  },
  {
    id: 'monastery', name: 'Moonlit Monastery', sub: 'Cloisters, a bell tower and a graveyard by moonlight.', indoor: false, size: 280, seed: 89, hdr: 'qwantani_night_puresky',
    tex: { ground: 'leafy_grass', wall: 'stone_wall_04', floor: 'monastery_stone_floor', roof: 'clay_roof_tiles', rock: 'rock_ground_02', metal: 'rusty_metal_04', wood: 'old_wood_floor' },
    light: { sun: 0xa8bcff, sunI: 1.1, sunDir: [-40, 70, 30], sky: 0x506090, groundCol: 0x18201a, hemi: 0.35, env: 0.5, bg: 0.6, exposure: 1.15, fog: 0x1c2438, fogD: 0.009, lamp: 0xffa850 },
    f: { buildings: 9, floors: 2, caves: 2, containers: 0, rocks: 30, trees: 60, walls: 40, crates: 14, towers: 3, catwalks: 1, lava: 0, jumpPads: 3, teleporters: 2, center: 'tower', props: ['wine_barrel_01', 'wooden_crate_01', 'street_lamp_01'] },
    weather: 'fireflies', palette: '#8aa0ff',
  },
  {
    id: 'foundry', name: 'Iron Foundry', sub: 'Indoor. Cavernous steel halls, molten pits and catwalks.', indoor: true, size: 200, seed: 101, hdr: 'wasteland_clouds_puresky',
    tex: { ground: 'garage_floor', wall: 'factory_brick', floor: 'metal_plate', roof: 'rusty_metal_grid', rock: 'dark_rock', metal: 'rusty_metal_grid', wood: 'wood_planks' },
    light: { sun: 0xffffff, sunI: 0, sunDir: [0, 1, 0], sky: 0x8a7a6a, groundCol: 0x201810, hemi: 0.5, env: 0.3, bg: 0, exposure: 1.1, fog: 0x1a1410, fogD: 0.012, lamp: 0xffa060 },
    f: { buildings: 0, floors: 2, caves: 0, containers: 10, rocks: 0, trees: 0, walls: 10, crates: 30, towers: 0, catwalks: 8, lava: 6, jumpPads: 4, teleporters: 2, center: 'reactor', props: ['steel_frame_shelves_01', 'portable_generator', 'propane_tank', 'metal_jerrycan', 'old_tyre', 'metal_toolbox'], rooms: 4 },
    weather: 'embers', palette: '#ff9a40',
  },
  {
    id: 'catacombs', name: 'The Catacombs', sub: 'Indoor. A labyrinth of crypts, ossuaries and flooded caves.', indoor: true, size: 190, seed: 113, hdr: 'qwantani_night_puresky',
    tex: { ground: 'cobblestone_floor_04', wall: 'castle_brick_broken_06', floor: 'cobblestone_floor_04', roof: 'rock_wall_08', rock: 'rock_wall_08', metal: 'rusty_metal_04', wood: 'old_wood_floor' },
    light: { sun: 0xffffff, sunI: 0, sunDir: [0, 1, 0], sky: 0x6a5a4a, groundCol: 0x100c08, hemi: 0.35, env: 0.25, bg: 0, exposure: 1.2, fog: 0x0e0b08, fogD: 0.02, lamp: 0xff9a40 },
    f: { buildings: 0, floors: 1, caves: 0, containers: 0, rocks: 10, trees: 0, walls: 0, crates: 18, towers: 0, catwalks: 2, lava: 0, jumpPads: 3, teleporters: 3, center: 'shrine', props: ['wine_barrel_01', 'wooden_crate_01', 'old_military_crate'], rooms: 6, cavey: true },
    weather: 'none', palette: '#c08a50',
  },
  {
    id: 'bunker', name: 'Bunker 13', sub: 'Indoor. A Cold War complex of labs, barracks and blast doors.', indoor: true, size: 200, seed: 127, hdr: 'snow_field_2_puresky',
    tex: { ground: 'concrete_floor_worn_001', wall: 'concrete_wall_004', floor: 'anti_skid_tiles', roof: 'painted_metal_shutter', rock: 'dark_rock', metal: 'painted_metal_shutter', wood: 'wood_planks' },
    light: { sun: 0xffffff, sunI: 0, sunDir: [0, 1, 0], sky: 0xb0c0d0, groundCol: 0x202428, hemi: 0.55, env: 0.35, bg: 0, exposure: 1.05, fog: 0x14181c, fogD: 0.012, lamp: 0xe8f0ff },
    f: { buildings: 0, floors: 2, caves: 0, containers: 4, rocks: 0, trees: 0, walls: 8, crates: 26, towers: 0, catwalks: 4, lava: 0, jumpPads: 3, teleporters: 2, center: 'reactor', props: ['steel_frame_shelves_01', 'metal_toolbox', 'portable_generator', 'metal_trash_can', 'cardboard_box_01', 'old_military_crate'], rooms: 5 },
    weather: 'none', palette: '#9ab0c8',
  },
];
export const mapById = (id: string) => MAPS.find(m => m.id === id) ?? MAPS[0];
