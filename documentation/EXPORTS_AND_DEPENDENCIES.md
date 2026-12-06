# Report exports, fonts and dependencies

## Excel / PDF save and share (`mobile-app/src/lib/exportFile.ts`)
Flow: build bytes (same filtered rows as on screen) -> base64 -> write to `FileSystem.cacheDirectory` -> verify the file exists and is non-empty -> `Sharing.shareAsync`.
Success is reported only after the share sheet returns without error; "sharing unavailable" and "cancelled" are not reported as success.
The cache directory is deliberate: the file is a temporary hand-off to the share sheet, not a stored record.

Dependencies (nothing is declared yet; versions are NOT guessed and package-lock.json is NOT hand-edited)
- Install with the Expo CLI, which resolves the versions for the project's SDK (expo 58.0.24) and updates package.json and package-lock.json itself:

      cd mobile-app && npx expo install expo-file-system expo-sharing && npx expo-doctor

- Until that is done the app will not bundle, because `exportFile.ts` imports both packages.
- The `expo-file-system/legacy` import path and `getInfoAsync` / `writeAsStringAsync` were NOT verified against the installed package (not installed here). If the installed SDK exposes a different API, adapt `exportFile.ts` only.
- No Android/iOS device test has been performed. Export is NOT verified until a device test passes.

## Arabic PDF (preserved from the verified implementation)
`utils/pdfWriter.ts` embeds TrueType fonts (Type0 / Identity-H). `utils/arabicText.ts` shapes Arabic (joining forms, lam-alef ligatures) and orders mixed text (simplified bidi). RTL documents reverse the column order and right-align cells.
Fonts: DejaVu Sans Regular/Bold subsets in `src/assets/fonts/*.ts` (base64); license `src/assets/fonts/FONT_LICENSE.txt`. Regenerate a subset:

    pyftsubset DejaVuSans.ttf --unicodes="U+0020-007E,U+00A0-00FF,U+0600-06FF,U+FB50-FDFF,U+FE70-FEFF,U+2013-2014,U+2018-201D,U+2022,U+2026,U+2192,U+200C-200F" \
      --no-hinting --layout-features='' --drop-tables+=GSUB,GPOS,GDEF,kern,name --output-file=dejavu-regular.ttf

Known limitations
- Font: only DejaVu Sans glyphs (Latin, Arabic, Persian letters in the subset); characters outside the subset print as `?`.
- Diacritics (tashkeel): not positioned (GPOS removed), so they may overlap the base letter.
- Truncation: a cell wider than its column is cut with "..."; there is no wrapping. Long free text (reasons, notes) can be truncated in PDF; Excel keeps the full text.
- Bidi is simplified (runs of Arabic / Latin / digits / neutrals), not full UAX #9: unusual mixes (nested embeddings, explicit direction marks) may order differently.
- PDF text extraction: the text layer is logical Arabic, but some readers (e.g. poppler `pdftotext`) show lam-alef ligatures with the two letters swapped. Visual rendering is correct.
