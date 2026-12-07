import { svgIcon, type IconDescriptor } from '@triiiceratops/plugin-sdk';

/**
 * Icon glyphs, authored as full SVG strings and validated through the SDK's
 * {@link svgIcon} into {@link IconDescriptor}s.
 *
 * The paths are the Phosphor "regular" glyphs core also ships (icon codegen
 * source: `FilePdf`, `DownloadSimple`), on the Phosphor `0 0 256 256` viewBox.
 */

const VIEW_BOX = '0 0 256 256';

const FILE_PDF_PATH =
    '<path d="M224,152a8,8,0,0,1-8,8H192v16h16a8,8,0,0,1,0,16H192v16a8,8,0,0,1-16,0V152a8,8,0,0,1,8-8h32A8,8,0,0,1,224,152ZM92,172a28,28,0,0,1-28,28H56v8a8,8,0,0,1-16,0V152a8,8,0,0,1,8-8H64A28,28,0,0,1,92,172Zm-16,0a12,12,0,0,0-12-12H56v24h8A12,12,0,0,0,76,172Zm88,8a36,36,0,0,1-36,36H112a8,8,0,0,1-8-8V152a8,8,0,0,1,8-8h16A36,36,0,0,1,164,180Zm-16,0a20,20,0,0,0-20-20h-8v40h8A20,20,0,0,0,148,180ZM40,112V40A16,16,0,0,1,56,24h96a8,8,0,0,1,5.66,2.34l56,56A8,8,0,0,1,216,88v24a8,8,0,0,1-16,0V96H152a8,8,0,0,1-8-8V40H56v72a8,8,0,0,1-16,0ZM160,80h28.69L160,51.31Z"/>';

/** The toolbar icon descriptor (the file-pdf glyph), validated by `svgIcon`. */
export const FILE_PDF_ICON: IconDescriptor = svgIcon(
    `<svg viewBox="${VIEW_BOX}">${FILE_PDF_PATH}</svg>`,
);

/** The export button's download glyph. */
export const DOWNLOAD_ICON: IconDescriptor = svgIcon(
    `<svg viewBox="${VIEW_BOX}"><path d="M224,144v64a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V144a8,8,0,0,1,16,0v56H208V144a8,8,0,0,1,16,0Zm-101.66,5.66a8,8,0,0,0,11.32,0l40-40a8,8,0,0,0-11.32-11.32L136,124.69V32a8,8,0,0,0-16,0v92.69L93.66,98.34a8,8,0,0,0-11.32,11.32Z"/></svg>`,
);
