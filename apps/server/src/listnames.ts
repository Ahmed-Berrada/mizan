import type { ListId } from '@mizan/core';

/**
 * Label (INCI) names of official lines that only give a chemical name. Reviewed by hand on
 * 2026-12-28, by CAS number and structure: edlists.org never gives the name printed on a pack, and
 * the glossary has a CAS number for one name in three only. Without this table, D5 would read
 * "not listed" under its label name, CYCLOPENTASILOXANE.
 */

/** Ethoxylated nonylphenol and octylphenol: the number counts the ethylene oxide units. */
const family = (name: string, units: number[]) => units.map((n) => `${name}-${n}`);
const NONOXYNOLS = [...family('NONOXYNOL', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 20, 23, 25, 30, 35, 40, 44, 50, 100, 120]), 'NONOXYNOL-9 IODINE', 'NONOXYNOL-12 IODINE'];
const OCTOXYNOLS = family('OCTOXYNOL', [1, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 20, 25, 30, 33, 40, 70]);
const MBC = ['4-METHYLBENZYLIDENE CAMPHOR'];
const TNPP = ['TRIS(NONYLPHENYL)PHOSPHITE'];

/** Names by substance id on edlists.org, the same in the three lists. */
export const ED_NAMES: Readonly<Record<string, readonly string[]>> = {
  // Nonylphenol ethoxylates, any length, then those of one length.
  ...Object.fromEntries(['329', '331', '333', '341', '343', '347', '370', '760'].map((ref) => [ref, NONOXYNOLS])),
  ...Object.fromEntries(['327', '328', '339'].map((ref) => [ref, family('NONOXYNOL', [1, 2])])),
  ...Object.fromEntries(['336', '340', '763', '772'].map((ref) => [ref, ['NONOXYNOL-1']])),
  ...Object.fromEntries(['330', '338', '342', '757'].map((ref) => [ref, ['NONOXYNOL-2']])),
  ...Object.fromEntries(['320', '334'].map((ref) => [ref, ['NONOXYNOL-4']])),
  ...Object.fromEntries(['332', '346', '775'].map((ref) => [ref, ['NONOXYNOL-5']])),
  '325': family('NONOXYNOL', [6, 7]),
  ...Object.fromEntries(['337', '781'].map((ref) => [ref, ['NONOXYNOL-6']])),
  ...Object.fromEntries(['319', '766', '787'].map((ref) => [ref, ['NONOXYNOL-7']])),
  ...Object.fromEntries(['324', '344'].map((ref) => [ref, ['NONOXYNOL-8']])),
  ...Object.fromEntries(['326', '345'].map((ref) => [ref, ['NONOXYNOL-9']])),
  ...Object.fromEntries(['323', '335', '778', '784'].map((ref) => [ref, ['NONOXYNOL-10']])),
  ...Object.fromEntries(['322', '769'].map((ref) => [ref, ['NONOXYNOL-15']])),
  // Octylphenol ethoxylates.
  '277': OCTOXYNOLS,
  '280': OCTOXYNOLS,
  '278': ['OCTOXYNOL-1'],
  '279': ['OCTOXYNOL-2'],
  '276': ['OCTOXYNOL-7'],
  // Phosphites of nonylphenol.
  '269': TNPP,
  '270': TNPP,
  '271': TNPP,
  '272': TNPP,
  '273': TNPP,
  // UV filters.
  ...Object.fromEntries(['358', '359', '360', '361', '362', '363', '364'].map((ref) => [ref, MBC])),
  '142': ['3-BENZYLIDENE CAMPHOR'],
  '163': ['BENZOPHENONE-3'],
  '173': ['BENZOPHENONE-1'],
  '174': ['BENZOPHENONE-2'],
  '241': ['ISOAMYL P-METHOXYCINNAMATE'],
  '811': ['BUTYL METHOXYDIBENZOYLMETHANE'],
  // Silicones.
  '150': ['CYCLOTETRASILOXANE', 'CYCLOMETHICONE'],
  '178': ['CYCLOPENTASILOXANE', 'CYCLOMETHICONE'],
  '179': ['CYCLOMETHICONE', 'CYCLOTETRASILOXANE', 'CYCLOPENTASILOXANE', 'CYCLOHEXASILOXANE'],
  // Plasticisers and phosphates.
  '123': ['TRICRESYL PHOSPHATE'],
  '132': ['BUTYL BENZYL PHTHALATE'],
  '133': ['DIETHYLHEXYL PHTHALATE'],
  '134': ['DIBUTYL PHTHALATE'],
  '181': ['TRIPHENYL PHOSPHATE'],
  '731': ['TRIMETHYL PENTANYL DIISOBUTYRATE'],
  '804': ['TRIETHYL PHOSPHATE'],
  '817': ['TRIETHYLHEXYL TRIMELLITATE'],
  // Preservatives, antioxidants, active ingredients.
  '144': ['BUTYLPARABEN'],
  '153': ['TRICLOCARBAN'],
  '155': ['SALICYLIC ACID'],
  '158': ['ISOBUTYLPARABEN'],
  '165': ['PROPYLPARABEN'],
  '166': ['RESORCINOL'],
  '177': ['METHYLPARABEN'],
  '194': ['BHT'],
  '216': ['BENZOTRIAZOLE'],
  '813': ['BENZOTRIAZOLE'],
  '243': ['TRICLOSAN'],
  '259': ['CHOLECALCIFEROL'],
  '260': ['DIBROMOCYANOACETAMIDE'],
  '264': ['BHA'],
  '371': ['THIABENDAZOLE'],
  '385': ['SODIUM FLUORIDE'],
  '744': ['LITHIUM CHLORIDE', 'LITHIUM CARBONATE', 'LITHIUM HYDROXIDE'],
  '792': ['IODOPROPYNYL BUTYLCARBAMATE'],
  '809': ['SODIUM CHLORATE'],
  '842': ['POTASSIUM CHLORATE'],
  '866': ['CLIMBAZOLE'],
  '883': ['IODINE'],
  '887': ['PVP-IODINE'],
  // Fragrance.
  '187': ['ACETYL HEXAMETHYL TETRALIN'],
  '256': ['TETRAMETHYL ACETYLOCTAHYDRONAPHTHALENES'],
  '265': ['BUTYLPHENYL METHYLPROPIONAL'],
  '368': ['HEXAMETHYLINDANOPYRAN'],
  // Others.
  '128': ["4,4'-ISOPROPYLIDENEDIPHENOL"],
  '182': ['DELTAMETHRIN'],
  '736': ['DIMETHYLAMINOPROPYLAMINE'],
};

/**
 * Lines no glossary name stands for, checked one by one. Their own title and CAS number are still
 * looked for on labels.
 */
export const ED_WITHOUT_LABEL_NAME: Readonly<Record<string, readonly string[]>> = {
  'alkylphenol, never an ingredient itself (its ethoxylates are above)': [
    '140', '160', '137', '281', '282', '283', '284', '285', '286', '287', '288', '289', '290', '291', '292', '293', '294', '295', '296', '297', '298', '299', '300', '301', '302', '303', '304', '305', '306',
    '307', '308', '309', '310', '311', '312', '313', '314', '315', '316', '317', '318', '351', '352', '353', '354', '355', '356', '193', '874',
  ],
  'pesticide, biocide or medicine': [
    '365', '366', '367', '357', '380', '715', '349', '722', '384', '381', '383', '373', '382', '798', '870', '863', '794', '253', '800', '796', '713', '868', '890', '387', '878', '244', '826', '233',
  ],
  'industrial chemical, plastic or rubber additive': [
    '348', '379', '275', '274', '392', '861', '185', '186', '196', '375', '191', '391', '192', '390', '386', '204', '201', '202', '872', '207', '389', '388', '378', '211', '122', '214', '374', '848', '226',
    '859', '255', '254', '240', '806', '377', '876', '249', '236', '250', '143', '802',
  ],
  'phthalate or ester without a glossary name': ['131', '141', '149', '218', '824', '246', '393'],
};

/** Names an annex line gives in its title only, or forgets: added to those of its own column. */
export const ANNEX_NAMES: Readonly<Partial<Record<ListId, Readonly<Record<string, readonly string[]>>>>> = {
  'annex-II': {
    '22': ['ANILINE'],
    '420': ['COAL TAR'],
    '463': ['BUTADIENE'],
    '1120': ['TOLUENE DIISOCYANATE'],
    '1377': ['BENZYLPARABEN'],
    '1383': ['TAGETES ERECTA FLOWER EXTRACT', 'TAGETES ERECTA FLOWER OIL'],
    '1386': ['QUATERNIUM-15'],
    '1388': ['CYCLOTETRASILOXANE'],
    '1506': ['HYDROXYLAMINE HCL', 'HYDROXYLAMINE SULFATE'],
  },
  'annex-III': { '308': ['TAGETES MINUTA FLOWER EXTRACT', 'TAGETES MINUTA FLOWER OIL'] },
};
