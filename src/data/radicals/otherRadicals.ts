import { KanjiRadical } from '../../types';
import { generateId } from '../../utils/path';
import {
  cNode,
  sNode,
  createLeftHarai,
  createRightHarai,
  createVerticalStroke,
  createHorizontalStroke,
  createDot,
  createBoxContour,
} from './strokeBuilders';

// ==========================================
// 旁 (TSUKURI) - RIGHT-SIDE RADICALS
// ==========================================
export const TSUKURI_RADICALS: KanjiRadical[] = [
  {
    id: 'rad_rittou',
    name: 'りっとう (刂)',
    char: '刂',
    category: 'tsukuri',
    contours: [
      // Left short vertical
      createVerticalStroke(590, 285, 46, 260),
      // Right long vertical with hook
      createVerticalStroke(765, 180, 48, 665, { hookLeft: true, hookW: 60, hookH: 70 }),
    ],
  },
  {
    id: 'rad_chikara',
    name: 'ちから (力)',
    char: '力',
    category: 'tsukuri',
    contours: [
      // Sweeping left harai
      createLeftHarai(715, 180, 490, 815, 48, 0.44),
      // Hooked shoulder
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(520, 310),
          cNode(790, 280),
          cNode(815, 290),
          cNode(780, 680),
          cNode(720, 630),
          cNode(735, 600),
          cNode(745, 340),
          cNode(520, 360),
        ],
      },
    ],
  },
  {
    id: 'rad_nobun',
    name: 'のぶん (攵)',
    char: '攵',
    category: 'tsukuri',
    contours: [
      // Top left harai
      createLeftHarai(715, 180, 560, 340, 44, 0.30),
      // Upper horizontal
      createHorizontalStroke(550, 320, 270, 42, { slant: 10 }),
      // Center sweeping harai
      createLeftHarai(720, 345, 510, 815, 46, 0.42),
      // Right long sweeping harai
      createRightHarai(620, 435, 875, 825, 52),
    ],
  },
  {
    id: 'rad_furutori',
    name: 'ふるとり (隹)',
    char: '隹',
    category: 'tsukuri',
    contours: [
      createLeftHarai(660, 175, 530, 350, 42, 0.30),
      createVerticalStroke(610, 335, 44, 505),
      createHorizontalStroke(570, 325, 280, 40, { slant: 8 }),
      createVerticalStroke(720, 185, 44, 655),
      createHorizontalStroke(645, 445, 215, 38, { slant: 6 }),
      createHorizontalStroke(645, 565, 215, 38, { slant: 6 }),
      createHorizontalStroke(610, 715, 265, 44, { slant: 8 }),
    ],
  },
  {
    id: 'rad_oogai',
    name: 'おおがい (頁)',
    char: '頁',
    category: 'tsukuri',
    contours: [
      createHorizontalStroke(530, 195, 340, 44, { slant: 8 }),
      createLeftHarai(670, 240, 565, 340, 42, 0.28),
      ...createBoxContour(580, 310, 240, 340, 40, 2),
      createLeftHarai(635, 660, 530, 820, 42, 0.38),
      createDot(760, 740, 48, 80, -35),
    ],
  },
  {
    id: 'rad_oozato',
    name: 'おおざと (阝)',
    char: '阝',
    category: 'tsukuri',
    contours: [
      // Vertical stem
      createVerticalStroke(760, 185, 48, 655),
      // Upper lobe
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(570, 230),
          cNode(720, 230),
          sNode(755, 310, { x: 755, y: 260 }, { x: 755, y: 360 }),
          cNode(600, 410),
          cNode(600, 370),
          sNode(710, 310, { x: 710, y: 350 }, { x: 710, y: 270 }),
          cNode(570, 270),
        ],
      },
      // Lower lobe
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(600, 410),
          cNode(730, 410),
          sNode(770, 520, { x: 770, y: 460 }, { x: 770, y: 580 }),
          cNode(590, 630),
          cNode(590, 590),
          sNode(725, 520, { x: 725, y: 570 }, { x: 725, y: 470 }),
          cNode(600, 450),
        ],
      },
    ],
  },
  {
    id: 'rad_miru',
    name: 'みる (見)',
    char: '見',
    category: 'tsukuri',
    contours: [
      ...createBoxContour(560, 190, 270, 420, 42, 2),
      createLeftHarai(630, 615, 520, 830, 44, 0.40),
      createVerticalStroke(735, 615, 46, 185, { hookRight: true, hookW: 60, hookH: 60 }),
    ],
  },
];

// ==========================================
// 冠 (KANMURI) - TOP-SIDE RADICALS
// ==========================================
export const KANMURI_RADICALS: KanjiRadical[] = [
  {
    id: 'rad_kusakanmuri',
    name: 'くさかんむり (艹)',
    char: '艹',
    category: 'kanmuri',
    contours: [
      // Long sweeping horizontal
      createHorizontalStroke(135, 260, 730, 46, { slant: 10 }),
      // Left vertical post with slight inward angle
      createVerticalStroke(340, 160, 46, 195),
      // Right vertical post with slight inward angle
      createVerticalStroke(615, 160, 46, 195),
    ],
  },
  {
    id: 'rad_ukanmuri',
    name: 'うかんむり (宀)',
    char: '宀',
    category: 'kanmuri',
    contours: [
      // Top central dot
      createDot(500, 170, 54, 74, 15),
      // Left downward dot/post
      createDot(205, 270, 48, 70, 25),
      // Right hooked roof contour
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(205, 235),
          cNode(795, 235),
          cNode(810, 245),
          cNode(775, 365),
          cNode(720, 325),
          cNode(735, 280),
          cNode(205, 280),
        ],
      },
    ],
  },
  {
    id: 'rad_takekanmuri',
    name: 'たけかんむり (⺮)',
    char: '⺮',
    category: 'kanmuri',
    contours: [
      // Left half
      createLeftHarai(330, 160, 205, 270, 42, 0.28),
      createHorizontalStroke(215, 260, 180, 40, { slant: 8 }),
      createVerticalStroke(345, 260, 42, 100),
      // Right half
      createLeftHarai(665, 160, 540, 270, 42, 0.28),
      createHorizontalStroke(550, 260, 185, 40, { slant: 8 }),
      createDot(755, 285, 44, 75, -30),
    ],
  },
  {
    id: 'rad_amekanmuri',
    name: 'あめかんむり (⻗)',
    char: '⻗',
    category: 'kanmuri',
    contours: [
      createHorizontalStroke(220, 160, 560, 44, { slant: 6 }),
      createVerticalStroke(478, 160, 44, 250),
      // Outer roof box
      createVerticalStroke(180, 235, 44, 175),
      createVerticalStroke(775, 235, 44, 175),
      createHorizontalStroke(180, 235, 640, 42, { slant: 6 }),
      // 4 Raindrops
      createDot(310, 310, 38, 55, 30),
      createDot(410, 310, 38, 55, 30),
      createDot(590, 310, 38, 55, -30),
      createDot(690, 310, 38, 55, -30),
    ],
  },
  {
    id: 'rad_hitoyane',
    name: 'ひとやね (𠆢)',
    char: '𠆢',
    category: 'kanmuri',
    contours: [
      createLeftHarai(500, 160, 135, 445, 52, 0.44),
      createRightHarai(495, 160, 865, 445, 54),
    ],
  },
  {
    id: 'rad_wakanmuri',
    name: 'わかんむり (冖)',
    char: '冖',
    category: 'kanmuri',
    contours: [
      createVerticalStroke(195, 245, 44, 140),
      createHorizontalStroke(195, 245, 610, 44),
      createVerticalStroke(760, 245, 44, 140, { hookLeft: true, hookW: 55, hookH: 60 }),
    ],
  },
  {
    id: 'rad_nabebuta',
    name: 'なべぶた (亠)',
    char: '亠',
    category: 'kanmuri',
    contours: [
      createDot(500, 165, 52, 75, 15),
      createHorizontalStroke(155, 275, 690, 46, { slant: 8 }),
    ],
  },
  {
    id: 'rad_anakanmuri',
    name: 'あなかんむり (穴)',
    char: '穴',
    category: 'kanmuri',
    contours: [
      createDot(500, 160, 52, 70, 15),
      createHorizontalStroke(215, 245, 570, 44, { slant: 6 }),
      createDot(200, 275, 44, 65, 25),
      createDot(760, 275, 44, 65, -25),
      createLeftHarai(380, 305, 270, 420, 38, 0.30),
      createDot(620, 360, 42, 65, -30),
    ],
  },
];

// ==========================================
// 脚 (ASHI) - BOTTOM-SIDE RADICALS
// ==========================================
export const ASHI_RADICALS: KanjiRadical[] = [
  {
    id: 'rad_kokoro',
    name: 'こころ (心)',
    char: '心',
    category: 'ashi',
    contours: [
      // Left dot
      createDot(215, 675, 48, 75, 35),
      // Main sweeping bed/cradle of heart
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(310, 620),
          sNode(480, 840, { x: 360, y: 780 }, { x: 620, y: 840 }),
          sNode(765, 660, { x: 710, y: 800 }, { x: 790, y: 640 }),
          cNode(780, 600),
          cNode(740, 625),
          sNode(480, 785, { x: 600, y: 785 }, { x: 380, y: 740 }),
        ],
      },
      // Center dot
      createDot(455, 650, 46, 70, -15),
      // Right upper dot
      createDot(785, 610, 48, 75, -35),
    ],
  },
  {
    id: 'rad_rekka',
    name: 'れっか・れんが (灬)',
    char: '灬',
    category: 'ashi',
    contours: [
      createDot(210, 755, 52, 85, 38),
      createDot(400, 745, 46, 75, 15),
      createDot(590, 745, 46, 75, -15),
      createDot(790, 740, 52, 85, -38),
    ],
  },
  {
    id: 'rad_hitoashi',
    name: 'ひとあし (儿)',
    char: '儿',
    category: 'ashi',
    contours: [
      createLeftHarai(375, 580, 195, 835, 48, 0.42),
      createVerticalStroke(615, 580, 48, 220, { hookRight: true, hookW: 75, hookH: 75 }),
    ],
  },
  {
    id: 'rad_sara',
    name: 'さら (皿)',
    char: '皿',
    category: 'ashi',
    contours: [
      createHorizontalStroke(215, 615, 570, 42, { slant: 6 }),
      createVerticalStroke(200, 615, 44, 215),
      createVerticalStroke(755, 615, 44, 215),
      createVerticalStroke(390, 640, 40, 160),
      createVerticalStroke(570, 640, 40, 160),
      createHorizontalStroke(140, 800, 720, 52, { slant: 6 }),
    ],
  },
];

// ==========================================
// 構え (KAMAE) - ENCLOSURE RADICALS
// ==========================================
export const KAMAE_RADICALS: KanjiRadical[] = [
  {
    id: 'rad_mongamae',
    name: 'もんがまえ (門)',
    char: '門',
    category: 'kamae',
    contours: [
      // Left gate pillar
      createVerticalStroke(165, 175, 46, 680),
      createHorizontalStroke(165, 230, 240, 40),
      createVerticalStroke(360, 230, 44, 260),
      createHorizontalStroke(165, 350, 240, 38),
      createHorizontalStroke(165, 460, 240, 40),
      // Right gate pillar with hook
      createHorizontalStroke(595, 230, 240, 40),
      createVerticalStroke(595, 230, 44, 260),
      createHorizontalStroke(595, 350, 240, 38),
      createHorizontalStroke(595, 460, 240, 40),
      createVerticalStroke(790, 175, 48, 680, { hookLeft: true, hookW: 65, hookH: 70 }),
    ],
  },
  {
    id: 'rad_kunigamae',
    name: 'くにがまえ (囗)',
    char: '囗',
    category: 'kamae',
    contours: createBoxContour(140, 165, 720, 690, 52),
  },
  {
    id: 'rad_hakogamae',
    name: 'はこがまえ (匚)',
    char: '匚',
    category: 'kamae',
    contours: [
      createHorizontalStroke(160, 185, 680, 50, { slant: 6 }),
      createVerticalStroke(160, 185, 52, 650),
      createHorizontalStroke(160, 785, 680, 52, { slant: 6 }),
    ],
  },
];

// ==========================================
// 繞・垂れ (NYO & TARE) - WRAPPING / OVERHANG
// ==========================================
export const NYO_TARE_RADICALS: KanjiRadical[] = [
  {
    id: 'rad_shinnyo',
    name: 'しんにょう (⻌)',
    char: '⻌',
    category: 'nyo',
    contours: [
      // Top dot
      createDot(235, 215, 54, 76, 25),
      // Curved zig-zag neck
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(160, 355),
          cNode(295, 335),
          cNode(325, 345),
          cNode(215, 470),
          cNode(285, 485),
          sNode(310, 540, { x: 310, y: 500 }, { x: 310, y: 580 }),
          cNode(155, 640),
          cNode(135, 595),
          cNode(245, 530),
          cNode(175, 500),
          cNode(240, 410),
          cNode(150, 410),
        ],
      },
      // Broad sweeping ocean wave tail (souwa) that cradles the tsukuri
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(155, 640),
          sNode(380, 755, { x: 230, y: 700 }, { x: 530, y: 810 }),
          sNode(760, 835, { x: 650, y: 835 }, { x: 860, y: 835 }),
          cNode(925, 835),
          cNode(900, 875),
          sNode(720, 875, { x: 830, y: 875 }, { x: 580, y: 875 }),
          sNode(340, 810, { x: 480, y: 875 }, { x: 230, y: 745 }),
          cNode(130, 680),
        ],
      },
    ],
  },
  {
    id: 'rad_madare',
    name: 'まだれ (广)',
    char: '广',
    category: 'tare',
    contours: [
      createDot(500, 160, 52, 75, 15),
      createHorizontalStroke(160, 265, 680, 48, { slant: 8 }),
      createLeftHarai(195, 265, 115, 845, 50, 0.36),
    ],
  },
  {
    id: 'rad_yamaidare',
    name: 'やまいだれ (疒)',
    char: '疒',
    category: 'tare',
    contours: [
      createDot(500, 160, 52, 75, 15),
      createHorizontalStroke(160, 265, 680, 48, { slant: 8 }),
      createLeftHarai(195, 265, 115, 845, 50, 0.36),
      createDot(130, 420, 44, 65, 25),
      createDot(165, 610, 42, 65, -30),
    ],
  },
  {
    id: 'rad_shikabane',
    name: 'しかばね (尸)',
    char: '尸',
    category: 'tare',
    contours: [
      createHorizontalStroke(180, 235, 560, 46, { slant: 6 }),
      createVerticalStroke(700, 235, 46, 210),
      createHorizontalStroke(210, 400, 530, 44, { slant: 6 }),
      createLeftHarai(210, 235, 115, 845, 50, 0.38),
    ],
  },
];
