# Build Plan

List the features that make up your project, high level and in rough build order.
Keep each item to one line; the details come later in `/feature`.

Run `/feature` to spec the next unchecked item, or `/feature 12` to pick one.
Keep completed items checked and append new features as the project grows.
Do not renumber completed features; their archived specs refer to those IDs.

## Your features

Items 1-11 shipped before the Blueprint was adopted.

- [x] 1. **Song persistence** - libSQL storage (local SQLite or Turso) with stable, collision-safe song slugs
- [x] 2. **Song editor** - bracket chord syntax, metadata fields, section headings, and an example song
- [x] 3. **Chord sheet view** - rendered song page with sections and preserved whitespace
- [x] 4. **Song library** - search, key and category filters, sorting, and pagination
- [x] 5. **Transposition** - change key for viewing without rewriting the stored source
- [x] 6. **Chord diagrams** - guitar voicings and piano pitch-class diagrams
- [x] 7. **Cookie ownership** - creator-only edit and delete, same-origin checks on changes
- [x] 8. **Sharing** - native share or copied song link
- [x] 9. **PDF export** - A4 portrait/landscape with embedded fonts and page numbers
- [x] 10. **Word export** - editable DOCX readable by Google Docs
- [x] 11. **Print styles** - print the chord sheet without the editing interface
- [x] 15. **Monthly song lineup** - plan each month's Sundays (every Sunday on the calendar), assigning 4 songs per Sunday: 1 Singspiration, 2 Worship (Praise & Worship), and 1 Closing (any category); slot pickers filter by category
- [x] 12. **Accounts** - real sign-in so song ownership works across devices, replacing cookie-only ownership
- [ ] 13. **Setlists** - group songs into a service setlist with per-song keys, shared or exported as one document
- [x] 14. **Performance mode** - full-screen, large-text or auto-scroll view for playing live
- [x] 16. **Reference video** - optional YouTube link on each song so team members can hear the original before rehearsal
- [x] 17. **Lyrics presenter** - two-window slide show of a song's or a Sunday lineup's lyrics (chords removed, one slide per section) for the projector, with a control window for the operator
- [x] 18. **Bible verse presenter** - look up and project Bible passages from a bundled public-domain translation (KJV), using the same control/audience windows as the lyrics presenter
<<<<<<< HEAD
- [x] 20. **Offline mode** - save every song, lineup, and the Bible on a device so a service can be viewed and presented without internet; editing stays online-only
=======
- [x] 19. **Song migration** - admin exports every song to one Excel file and imports it in another environment, skipping songs already there
>>>>>>> b7bcd425a6dfb2596ffec2ec0cac0c42ae6d26af

Item 15 was added after 12-14 and is built first. Build order follows list order, not ID.
