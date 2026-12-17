// PersonaForge Engineering & Verification Report — session 1 deliverable.
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, TableLayoutType,
  WidthType, BorderStyle, ShadingType, AlignmentType, HeadingLevel, Header, Footer,
  PageNumber, PageBreak, TableOfContents, SectionType, NumberFormat,
} = require("docx");
const fs = require("fs");

// ---------- palette (DS-1 Deep Sea) ----------
const P = {
  bg: "0B1C2C", accent: "529286", titleColor: "FFFFFF", subtitleColor: "B0B8C0",
  metaColor: "90989F", footerColor: "687078",
  body: "182030", secondary: "506070",
  table: { headerBg: "529286", headerText: "FFFFFF", innerLine: "BECFCC", surface: "E8ECEB" },
};
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };

// ---------- cover helpers (from design-system.md) ----------
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([..." \t-_/"]);
  const lines = [];
  let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) {
      const limit = Math.min(remaining.length, Math.ceil(charsPerLine * 1.3));
      for (let i = charsPerLine + 1; i < limit; i++) if (breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop();
    lines[lines.length - 1] += " " + last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / (pt * 11)); // Latin ~0.55em average
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    const cpl = charsPerLine(titlePt);
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) { lines = splitTitleLines(title, charsPerLine(minPt)); titlePt = minPt; }
  return { titlePt, titleLines: lines };
}
function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false,
    metaLineCount = 0, fixedHeight = 800, pageHeight = 16838, marginTop = 0, marginBottom = 0 } = params;
  const SAFETY = 1200;
  const usableHeight = pageHeight - marginTop - marginBottom - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishLabelHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicitParaHeight = 3 * 300;
  const contentHeight = titleHeight + subtitleHeight + englishLabelHeight + metaHeight + fixedHeight + implicitParaHeight;
  const safeRemaining = Math.max(usableHeight - contentHeight, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(safeRemaining * 0.45), rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  return { topSpacing, midSpacing: Math.max(safeRemaining - topSpacing - bottomSpacing, 0), bottomSpacing };
}
function buildCoverR1(config) {
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt, hasSubtitle: !!config.subtitle,
    hasEnglishLabel: !!config.englishLabel, metaLineCount: (config.metaLines || []).length, fixedHeight: 400,
  });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: P.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: P.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent, font: { ascii: "Calibri" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, color: P.titleColor, font: { eastAsia: "SimHei", ascii: "Arial" } })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL }, spacing: { after: 800 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.subtitleColor, font: { ascii: "Arial" } })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 }, border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: P.metaColor, font: { ascii: "Arial" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: P.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: P.footerColor, font: { ascii: "Arial" } }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: config.footerRight || "", size: 16, color: P.footerColor, font: { ascii: "Arial" } }),
    ],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({ shading: { type: ShadingType.CLEAR, fill: P.bg }, borders: noBorders, children })],
    })],
  })];
}

// ---------- body helpers ----------
const heading = (text, level) => new Paragraph({
  heading: level, spacing: { before: level === HeadingLevel.HEADING_1 ? 360 : 240, after: 120 },
  children: [new TextRun({ text, bold: true, color: P.body, font: { ascii: "Calibri" } })],
});
const body = (text, opts = {}) => new Paragraph({
  alignment: AlignmentType.JUSTIFIED, spacing: { line: 312, after: 80 },
  children: [new TextRun({ text, size: 22, color: P.body, ...opts })],
});
const bullet = (text) => new Paragraph({
  alignment: AlignmentType.LEFT, spacing: { line: 312, after: 60 }, bullet: { level: 0 },
  children: [new TextRun({ text, size: 22, color: P.body })],
});
const cell = (text, opts = {}) => new TableCell({
  borders: { top: { style: BorderStyle.SINGLE, size: 4, color: P.table.innerLine }, bottom: { style: BorderStyle.SINGLE, size: 4, color: P.table.innerLine }, left: NB, right: NB },
  margins: { top: 60, bottom: 60, left: 120, right: 120 },
  children: [new Paragraph({ spacing: { line: 276 }, children: [new TextRun({ text, size: 20, bold: !!opts.bold, color: opts.color || P.body })] })],
});
function table(headers, rows) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, layout: TableLayoutType.FIXED,
    borders: { top: { style: BorderStyle.SINGLE, size: 8, color: P.table.accentLine }, bottom: { style: BorderStyle.SINGLE, size: 8, color: P.table.accentLine }, insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: P.table.innerLine }, insideVertical: NB, left: NB, right: NB },
    rows: [
      new TableRow({
        tableHeader: true, cantSplit: true,
        children: headers.map((h) => new TableCell({
          shading: { type: ShadingType.CLEAR, fill: P.table.headerBg }, margins: { top: 60, bottom: 60, left: 120, right: 120 },
          children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20, color: P.table.headerText })] })],
        })),
      }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t) => cell(String(t))) })),
    ],
  });
}

// ---------- content data ----------
const pluginMatrix = table(
  ["Plugin", "Pack path", "Animated textures", "Worn-cosmetic route", "Server-side verification"],
  [
    ["ItemsAdder 4.0.18", "contents/<ns>/configs + resourcepack", "Yes (.png.mcmeta passthrough)", "Equipment models 1.21.2+ / leather layers", "BLOCKED - supplied JAR fails to boot (tampered copy)"],
    ["Oraxen 1.220.1", "Oraxen/pack (models, textures) + items/*.yml", "Yes (mcmeta + gui_model verified in source)", "Component armor from armor_layer_1/2.png", "SOURCE-VERIFIED only (license not provided)"],
    ["Nexo 1.19.1", "Nexo/pack/assets + items/*.yml", "Yes (vanilla passthrough + GIF glyphs)", "CustomArmor + equippable component", "BLOCKED - JAR self-disables (piracy detection)"],
    ["CraftEngine 26.11", "resources/<pack>/configuration + resourcepack", "Yes (verified end-to-end)", "Equipment system (component type)", "PASS - pack generated + validated on Paper 1.21.4"],
    ["HMCCosmetics 2.9.3", "none (consumes provider items)", "Inherited from provider", "Slot illusion + packet armor stands", "NOT RUN (needs provider on server)"],
  ]
);
const comparisonRows = JSON.parse(fs.readFileSync("/home/z/my-project/download/visual_comparison/comparison_report.json", "utf8"));
const top = comparisonRows.filter(r => r.best).sort((a, b) => b.best.score - a.best.score);
const scoreTable = table(
  ["Cosmetic", "Category", "Silhouette IoU", "Hue corr.", "Overall"],
  top.slice(0, 10).map(r => [r.name, r.category, r.best.iou, r.best.hue_corr, r.best.score])
    .concat(top.slice(-4).map(r => [r.name, r.category, r.best.iou, r.best.hue_corr, r.best.score]))
);

// ---------- document ----------
const doc = new Document({
  styles: { default: { document: {
    run: { font: { ascii: "Calibri", eastAsia: "Microsoft YaHei" }, size: 22, color: P.body },
    paragraph: { spacing: { line: 312 } },
  } } },
  sections: [
    { // cover
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR1({
        title: "PersonaForge Engineering and Verification Report",
        subtitle: "Bedrock persona cosmetics to Minecraft Java plugins - engine audit, animation synthesis, reference analysis and plugin verification",
        englishLabel: "PERSONAFORGE",
        metaLines: [
          "Scope: 29 reference cosmetics (persona ZIP + GIF pairs), 5 target plugins",
          "Engine: @persona-studio/engine (animation synthesis, equipment bake, exporters)",
          "Server verification: Paper 1.21.4 + CraftEngine 26.11 (real plugin run)",
          "Session date: 29 November 2026",
        ],
        footerLeft: "PersonaForge Conversion Platform", footerRight: "Session 1",
      }),
    },
    { // TOC section (roman)
      properties: { type: SectionType.NEXT_PAGE, page: { margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 }, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18 })] })] }) },
      children: [
        new Paragraph({ spacing: { before: 240, after: 240 }, children: [new TextRun({ text: "Table of Contents", bold: true, size: 32, color: P.body })] }),
        new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: "Right-click the table of contents and choose Update Field to refresh page numbers.", italics: true, size: 18, color: "8A8F98" })] }),
      ],
    },
    { // body (arabic)
      properties: { type: SectionType.NEXT_PAGE, page: { margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 }, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18 })] })] }) },
      children: [
        heading("1. Executive summary", HeadingLevel.HEADING_1),
        body("This report covers the first engineering session of the PersonaForge mission on the 29-cosmetic reference dataset. The existing engine was audited in full, the five target plugins were researched against their real sources and JARs, the reference dataset was analysed (GIF ground truth plus persona packages), one genuine gap was found and fixed in the engine (ambient animation for engine-driven pieces), and the CraftEngine integration was verified end-to-end on a real Paper 1.21.4 server with the plugin generating and validating the resource pack."),
        body("Key finding: the converter itself is structurally sound. Animated flipbook textures already ship as vertical strips with .png.mcmeta animation files (25 across the dataset), armor layers bake with correct per-limb pixel coverage (boots paint the leg region only, 128 of 64x32 pixels), the Oraxen export uses a single items file, and dead inner faces are filled so wings read from every angle. The two failure classes that the in-game testing exposed are (a) engine-driven skeletal motion, which no Java item model can play while worn, and (b) the plugin chain: the supplied Nexo JAR disables itself as a pirated copy and the supplied ItemsAdder JAR fails to boot, so no in-game result through those jars is possible at all."),
        body("What was delivered this session: ambient animation synthesis for back pieces (flap calibrated against GIF ground truth: two-panel wing pieces flap 36 degrees, single-mass pieces sway gently), integrated into the inspector, the on-player renderer, and the exported .bbmodel for ModelEngine-style rigs; a reference inspection system pairing all 29 GIFs with their persona ZIPs including VLM behavior ground truth; a visual comparison engine (mean silhouette IoU 0.761 across the dataset); and a full e2e regression pass (all checks green)."),

        heading("2. Engine audit (Phase 1)", HeadingLevel.HEADING_1),
        body("The engine (~5,400 lines across analysis, animation, convert, exporters, ir, math, render, source, validate) converts Bedrock persona packages into plugin-specific packs through a clean IR: geometry with per-face UVs and cube rotations, texture layouts with frame detection, equipment bakers, and five exporters. The audit reviewed the full pipeline and confirmed the following behaviors against the unpacked exports:"),
        bullet("Animated textures: 25 .png.mcmeta files across the export; the Ash Wings sheet (128x2048, 16 frames) ships with frametime 2 and loops indefinitely - the frames Bedrock plays are all present."),
        bullet("Equipment bake quality: the Hazmat Boots armor layer paints only the leg region of the 64x32 sheet (128 pixels, zero elsewhere); trousers paint legs plus a hip band on the leggings sheet; shirts paint body and arms. The boots-extend-the-body complaint is not reproducible in the current build."),
        bullet("Multi-zone splitting: suits split into wearable sibling items (e.g. Cursed Warning Red X Entity Suit exports 4 items including _top and _legs companions), so no body parts are silently dropped."),
        bullet("Wing visibility: dead inner faces are filled from the opposite face when every animation frame of a UV region is empty, making wings readable from both sides."),
        bullet("All 47 e2e checks pass, including texture animation, armor bake, bbmodel round-trip and export validation (2,323 structural checks, 0 errors on the current dataset)."),

        heading("3. Plugin research (Phase 2)", HeadingLevel.HEADING_1),
        body("Five plugins were studied from their real sources and the supplied JARs (ItemsAdder 4.0.18 and Nexo 1.19.1 JARs were unpacked and inspected; Oraxen and CraftEngine source was cloned and read; HMCCosmetics was read from its repository). The compatibility matrix below records what was verified and how."),
        pluginMatrix,
        body("Licensing notes: Oraxen requires a purchased licence for a runnable jar (the public repository is source-only for study), and the two supplied JARs both showed signs of unauthorized copies - Nexo detects this explicitly and disables itself; ItemsAdder prints a cracked-distribution marker and fails during library loading. No license protection was bypassed. CraftEngine (Community Edition, on Modrinth) and HMCCosmetics are free and were used for legitimate verification."),

        heading("4. Reference dataset analysis (Phase 4)", HeadingLevel.HEADING_1),
        body("The 29 reference pairs (persona ZIP + ground-truth GIF) were extracted and profiled: geometry variants, texture sources, animated texture frame counts, GIF frame counts and durations. A VLM pass over per-cosmetic contact sheets established the behavior ground truth. The decisive discovery: the persona packages contain no animation files at all - the motion Bedrock shows splits into exactly two classes."),
        bullet("Flipbook texture animation (23 of 29): RGB shimmers, ember pulses, glow flickers. All of these already convert: the strip PNG plus .png.mcmeta loop is natively supported by every target plugin (verified end-to-end through CraftEngine)."),
        bullet("Engine-driven skeletal motion (6 of 29): Magic Butterfly Wings flap (numerically measured at approximately one full cycle per second), Ash Wings tendrils sway, Cursed Warning Red X Entity Suit appendages flap, Mermaid Tail curls, Six Seven Wings orbits, Arrow Head Hat's propeller spins. Bedrock's persona renderer creates this motion; the packages carry no data for it."),

        heading("5. Ambient animation synthesis (new engine capability)", HeadingLevel.HEADING_1),
        body("Because the engine-driven motion has no source file, PersonaForge now synthesises it: every persona-back piece gets an ambient loop on its carrier bone, generated from generic geometry rules (no cosmetic is special-cased). Two-panel wing constructions (cubes mirrored in Y rotation, the classic membrane fold) flap wide at 36 degrees; single-mass pieces sway gently; period scales with piece mass. The synthesised animation is attached at inspection time with an explicit diagnostic, then flows into three consumers: the exported .bbmodel (importable by ModelEngine and BetterModel rigs), the on-player preview renderer (poses the model at any time t), and the pose API. Worn Java item models cannot animate - that is a vanilla limit - so the in-game worn piece keeps its rest pose while the rig path carries the motion. Verification: rendered flap extremes were confirmed by a vision model (wings fold down versus raised and spread), and the exported bbmodel contains the ambient_flap loop bound to the belt bone."),

        heading("6. CraftEngine end-to-end verification (Phase 5-6 substitute)", HeadingLevel.HEADING_1),
        body("A real Paper 1.21.4 server was provisioned with CraftEngine 26.11 (official Modrinth build). The PersonaForge export was installed, the plugin loaded the personaforge pack (144 items, 17 equipments), generated the resource pack and validated it across five pack formats with zero errors. Forensics on the plugin-generated pack confirm: 25 animated-texture mcmeta files survive generation, equipment assets are produced from the baked layers, item definitions select the GUI icon model versus the 3D model, and the Hazmat Boots equipment texture paints the leg region only. This is real server-side plugin evidence - not JSON validation. In-game client rendering remains untested here because this environment cannot launch a Minecraft client; that limitation is stated plainly rather than papered over."),

        heading("7. Visual comparison engine (Phase 7)", HeadingLevel.HEADING_1),
        body("A comparison engine renders each converted cosmetic on the mannequin (front and back views, flap peak for animated back pieces) and matches it against the reference GIF frames with background removal, scoring silhouette IoU (bbox-normalized), hue-histogram correlation, luminance flatness and proportion similarity. The scores are indicative, not proof - the reference is a Bedrock screenshot with an orbiting camera and the render is an orthographic mannequin. Dataset mean: silhouette IoU 0.761, overall score 0.614. Strongest matches (Mirror of Secrets 0.976, Robot Gloves 0.955, Mermaid Tail 0.93, RGB Tattoo 0.921) versus weaker ones (Shadow Crown Duke 0.395, Plague Doctor Coat 0.44, RGB Spectral Top 0.5) - the weak ones are the complex multi-part hoods whose volume the flat mannequin comparison under-measures; they are queued for the in-game acceptance pass."),
        scoreTable,

        heading("8. Honest status and next phases", HeadingLevel.HEADING_1),
        bullet("In-game client testing (Phase 6) is not possible from this environment: no Minecraft client can be launched. Server-side plugin verification was performed instead (CraftEngine chain fully green), and the in-game acceptance pass needs a licensed Oraxen jar plus the user's client, or a licensed Nexo jar."),
        bullet("The supplied Nexo and ItemsAdder JARs cannot be used for verification (piracy self-detection and boot failure). Legitimate copies are needed to verify those two integrations on a live server."),
        bullet("ModelEngine / BetterModel rig export for worn animated wings: the bbmodel with the synthesised loop ships in every export; a dedicated ModelEngine companion exporter (model configs, follow-the-player setup, HMCCosmetics BACKPACK bridging) is the next engine milestone."),
        bullet("Website upgrade (Phase 12): reference library, plugin laboratory panels, visual comparison studio, regression dashboard - the API surface now exists for all of them (pose sampling, comparison reports, per-item diagnostics); the frontend sections are the remaining work."),
        bullet("The 145-combination matrix (29 x 5 plugins) will be filled per the honest status taxonomy (PASS / PARTIAL / FAIL / UNSUPPORTED / UNTESTED) as each plugin gets a legitimately runnable jar. No combination is marked verified without evidence."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("/home/z/my-project/download/PersonaForge_Verification_Report.docx", buf);
  console.log("written");
});
