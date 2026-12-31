import { KanjiRadical } from '../../types';
import { generateId } from '../../utils/path';
import {
  cNode,
  sNode,
  createLeftHarai,
  createVerticalStroke,
  createHorizontalStroke,
  createDot,
  createRisingSweep,
  createBoxContour,
} from './strokeBuilders';

// ==========================================
// 偏 (HEN) - LEFT-SIDE RADICALS
// ==========================================
export const HEN_RADICALS: KanjiRadical[] = [
  {
    id: 'rad_ninben',
    name: 'にんべん (亻)',
    char: '亻',
    category: 'hen',
    contours: [
      // Elegant tapered harai
      createLeftHarai(295, 175, 125, 520, 48, 0.42),
      // Clean vertical stem
      createVerticalStroke(228, 385, 46, 455),
    ],
  },
  {
    id: 'rad_sanzui',
    name: 'さんずい (氵)',
    char: '氵',
    category: 'hen',
    contours: [
      // Top teardrop dot
      createDot(235, 235, 56, 76, 28),
      // Middle teardrop dot
      createDot(195, 465, 52, 72, 32),
      // Bottom rising dynamic sweep
      createRisingSweep(140, 815, 335, 625, 54, 8),
    ],
  },
  {
    id: 'rad_kihen',
    name: 'きへん (木)',
    char: '木',
    category: 'hen',
    contours: [
      // Top horizontal
      createHorizontalStroke(105, 380, 290, 44, { slant: 14 }),
      // Central vertical
      createVerticalStroke(242, 185, 46, 645),
      // Left graceful sweeping harai
      createLeftHarai(242, 420, 105, 785, 42, 0.45),
      // Right balanced dot/stop
      createDot(325, 570, 48, 80, -32),
    ],
  },
  {
    id: 'rad_tehen',
    name: 'てへん (扌)',
    char: '扌',
    category: 'hen',
    contours: [
      // Upper horizontal
      createHorizontalStroke(115, 320, 270, 44, { slant: 15 }),
      // Vertical hooked stem
      createVerticalStroke(252, 175, 46, 655, { hookLeft: true, hookW: 55, hookH: 60 }),
      // Rising upward diagonal sweep
      createRisingSweep(110, 680, 370, 500, 48, 8),
    ],
  },
  {
    id: 'rad_gonben',
    name: 'ごんべん (言)',
    char: '言',
    category: 'hen',
    contours: [
      // Top dot
      createDot(240, 205, 56, 75, 30),
      // Long top horizontal bar
      createHorizontalStroke(120, 280, 245, 42, { slant: 8 }),
      // Middle bars
      createHorizontalStroke(152, 355, 180, 36, { slant: 6 }),
      createHorizontalStroke(152, 425, 180, 36, { slant: 6 }),
      // Mouth (口) with genuine proportions
      ...createBoxContour(148, 510, 190, 270, 40),
    ],
  },
  {
    id: 'rad_itohen',
    name: 'いとへん (糸)',
    char: '糸',
    category: 'hen',
    contours: [
      // Upper knot horizontal & diagonals
      createHorizontalStroke(155, 185, 155, 40, { slant: 8 }),
      createLeftHarai(250, 225, 145, 365, 42, 0.35),
      createHorizontalStroke(135, 355, 195, 40, { slant: 10 }),
      createLeftHarai(275, 395, 135, 535, 44, 0.35),
      // Lower vertical stem
      createVerticalStroke(215, 530, 44, 300),
      // Left dot
      createDot(145, 665, 42, 65, 25),
      // Right dot
      createDot(290, 665, 42, 65, -25),
    ],
  },
  {
    id: 'rad_nogihen',
    name: 'のぎへん (禾)',
    char: '禾',
    category: 'hen',
    contours: [
      // Top slant
      createLeftHarai(330, 205, 150, 275, 42, 0.25),
      // Horizontal bar
      createHorizontalStroke(110, 400, 275, 44, { slant: 12 }),
      // Vertical stem
      createVerticalStroke(240, 285, 46, 545),
      // Left harai
      createLeftHarai(240, 445, 105, 785, 42, 0.45),
      // Right dot
      createDot(325, 570, 46, 75, -30),
    ],
  },
  {
    id: 'rad_kanehen',
    name: 'かねへん (金)',
    char: '金',
    category: 'hen',
    contours: [
      // Top roof harai
      createLeftHarai(245, 165, 105, 340, 44, 0.35),
      createDot(250, 240, 46, 70, -25),
      // Horizontal bars
      createHorizontalStroke(145, 340, 200, 38, { slant: 6 }),
      createHorizontalStroke(130, 440, 230, 40, { slant: 6 }),
      // Central vertical
      createVerticalStroke(230, 340, 42, 380),
      // Middle dots
      createDot(165, 540, 40, 60, 35),
      createDot(305, 540, 40, 60, -35),
      // Bottom long rising bar
      createHorizontalStroke(100, 720, 290, 46, { slant: 16 }),
    ],
  },
  {
    id: 'rad_hihen',
    name: 'ひへん (日)',
    char: '日',
    category: 'hen',
    contours: createBoxContour(145, 230, 195, 560, 42, 1),
  },
  {
    id: 'rad_tsukihen',
    name: 'つきへん・肉月 (月)',
    char: '月',
    category: 'hen',
    contours: [
      // Left sweeping outer stroke
      createLeftHarai(150, 205, 125, 835, 44, 0.20),
      // Right vertical with hook
      createVerticalStroke(290, 205, 44, 630, { hookLeft: true, hookW: 55, hookH: 60 }),
      // Top horizontal
      createHorizontalStroke(150, 205, 184, 42),
      // Inner crossbars
      createHorizontalStroke(180, 395, 120, 36),
      createHorizontalStroke(180, 565, 120, 36),
    ],
  },
  {
    id: 'rad_kuchihen',
    name: 'くちへん (口)',
    char: '口',
    category: 'hen',
    contours: createBoxContour(130, 340, 230, 320, 44),
  },
  {
    id: 'rad_tsuchihen',
    name: 'つちへん (土)',
    char: '土',
    category: 'hen',
    contours: [
      createHorizontalStroke(135, 355, 210, 44, { slant: 12 }),
      createVerticalStroke(230, 205, 46, 520),
      createRisingSweep(110, 725, 360, 605, 52, 8),
    ],
  },
  {
    id: 'rad_onnahen',
    name: 'おんなへん (女)',
    char: '女',
    category: 'hen',
    contours: [
      // Left diagonal slash turning right
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(275, 180),
          cNode(320, 185),
          cNode(155, 595),
          cNode(365, 545),
          cNode(365, 595),
          cNode(115, 650),
        ],
      },
      // Crossing sweeping harai
      createLeftHarai(280, 340, 105, 835, 44, 0.42),
      // Piercing horizontal rising bar
      createHorizontalStroke(95, 470, 305, 44, { slant: 22 }),
    ],
  },
  {
    id: 'rad_risshinben',
    name: 'りっしんべん (忄)',
    char: '忄',
    category: 'hen',
    contours: [
      createDot(150, 385, 46, 75, 35),
      createDot(315, 365, 44, 70, -25),
      createVerticalStroke(230, 175, 48, 675),
    ],
  },
  {
    id: 'rad_hihen_fire',
    name: 'ひへん (火)',
    char: '火',
    category: 'hen',
    contours: [
      createDot(145, 385, 44, 70, 30),
      createLeftHarai(240, 220, 105, 805, 42, 0.42),
      createDot(280, 440, 46, 75, -25),
      createDot(330, 640, 48, 80, -35),
    ],
  },
  {
    id: 'rad_mehen',
    name: 'めへん (目)',
    char: '目',
    category: 'hen',
    contours: createBoxContour(145, 230, 195, 560, 42, 2),
  },
  {
    id: 'rad_kurumahen',
    name: 'くるまへん (車)',
    char: '車',
    category: 'hen',
    contours: [
      createHorizontalStroke(135, 240, 210, 40, { slant: 8 }),
      ...createBoxContour(130, 330, 220, 250, 40, 1),
      createHorizontalStroke(95, 645, 290, 46, { slant: 18 }),
      createVerticalStroke(228, 175, 46, 675),
    ],
  },
  {
    id: 'rad_kaihen',
    name: 'かいへん (貝)',
    char: '貝',
    category: 'hen',
    contours: [
      ...createBoxContour(135, 220, 210, 440, 40, 2),
      createLeftHarai(200, 665, 120, 815, 40, 0.35),
      createDot(285, 740, 46, 75, -35),
    ],
  },
  {
    id: 'rad_yumihen',
    name: 'ゆみへん (弓)',
    char: '弓',
    category: 'hen',
    contours: [
      createHorizontalStroke(140, 235, 185, 42, { slant: 6 }),
      createVerticalStroke(140, 235, 44, 210),
      createHorizontalStroke(140, 405, 160, 40, { slant: 6 }),
      createVerticalStroke(256, 405, 44, 180),
      createHorizontalStroke(140, 545, 160, 40, { slant: 6 }),
      createVerticalStroke(140, 545, 44, 280, { hookRight: true, hookW: 55, hookH: 60 }),
    ],
  },
  {
    id: 'rad_kozatohen',
    name: 'こざとへん (阝)',
    char: '阝',
    category: 'hen',
    contours: [
      // Vertical stem
      createVerticalStroke(160, 185, 46, 655),
      // Upper lobe
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(185, 230),
          cNode(310, 230),
          sNode(350, 310, { x: 350, y: 260 }, { x: 350, y: 360 }),
          cNode(205, 410),
          cNode(205, 370),
          sNode(305, 310, { x: 305, y: 350 }, { x: 305, y: 270 }),
          cNode(185, 270),
        ],
      },
      // Lower lobe
      {
        id: generateId(),
        closed: true,
        nodes: [
          cNode(205, 410),
          cNode(325, 410),
          sNode(365, 520, { x: 365, y: 460 }, { x: 365, y: 580 }),
          cNode(195, 630),
          cNode(195, 590),
          sNode(320, 520, { x: 320, y: 570 }, { x: 320, y: 470 }),
          cNode(205, 450),
        ],
      },
    ],
  },
];
