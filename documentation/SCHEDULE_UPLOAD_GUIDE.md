# Monthly schedule upload (Excel) - format and rules
Template: `documentation/templates/schedule_template.xlsx` (8 employees x 31 days, December 2026). Sizes vary per store; B2:I32 is only an example.
## Layout (first sheet only)
| | A | B | C | ... |
|---|---|---|---|---|
| **1** | (any label) | Staff ID | Staff ID | ... |
| **2** | date | code | code | ... |
- **Row 1**: Staff IDs starting at B1 (text or number). Every Staff ID must be an ACTIVE employee of the chosen store.
- **Column A**: dates of ONE calendar month starting at A2 (real Excel dates, `YYYY-MM-DD`, or `D/M/YYYY` day-first). Up to 31 rows.
- **Cells**: `AM`, `PM`, `BETWEEN`, `SUPPORT AM`, `SUPPORT PM`, `SUPPORT BETWEEN`, `FULL` (spaces/hyphens/case do not matter) or `ANNUAL LEAVE` / `SICK LEAVE`. Shift codes must be configured and active (Attendance settings, Master only).
- **Empty cell** = no scheduled entry (day off). It is reported as a warning count, not an error.
## What happens
1. **Check** (preview): the server reads the file (max 1 MB, `.xlsx`), reports every problem with its exact cell (unknown Staff ID, unknown/inactive shift, bad/duplicate/out-of-month date, column without a Staff ID, ...). Nothing live changes; the rows are staged server-side for 1 hour.
2. **Approve**: applies atomically. If an entry already exists for an employee/date: identical = untouched; different = needs your explicit agreement to replace (the old value is archived in `schedule_entry_history`); an entry that already has recorded attendance can NEVER be replaced.
3. Everything is audited (preview, rejection, approval, cancel).
Who can upload: Master, Area Manager (own area stores), Store Manager (own store). Assumption: any month may be uploaded.
## Not stored / limits
The original .xlsx is not kept (only its SHA-256 and the parsed result). Excel macros/formulas are ignored (cached values are read). Files saved by Excel/LibreOffice/Google Sheets have not been tested; the reader was tested on a real .xlsx written by openpyxl plus hand-made edge cases (inline strings, rich text, entities, stored/deflated, zip-bomb, truncated, not a zip).
