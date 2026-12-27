# Problem layouts and Zen mode

## Layouts

The control is at the right end of the tab row of a problem. `D` goes between Column and the layout with two sides that you used last. The palette has a command for each one.

| Layout               | Left                                   | Right                                                                                                  |
| -------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Column (the default) | Statement, samples and submit box      | Codeforces' side boxes                                                                                 |
| Desk                 | The statement, which scrolls by itself | The samples, with the code box under them                                                              |
| Bench                | The statement, which scrolls by itself | The code box, with a tests panel under it: your output, and a tick or a cross on each test after a run |

- **What it needs:** an Overclock theme and a window at least 1120 px wide. A narrower window shows Column, and your choice stays saved.
- **Lines you drag:** between the two sides, and between the two parts of the right side. The arrow keys move a line that has the focus, `Shift` makes bigger steps, and a double click brings the default back.
- **The height in Desk:** the samples take the height they need, and the code box gets the rest, at least 5 lines with Submit in view. When more samples follow under the edge, **More below** goes to them. A height you drag stays until you press **Fit samples** or double click the line.
- **A run in Desk:** each sample gets a tick or a cross, and the first one that failed shows your output beside the expected one.
- **Side boxes:** in Desk and Bench they open from **Sidebar** in the tab row.

## Zen mode

`Z` turns it on and off. It stays on from problem to problem.

- **What stays:** the title, the limits, the statement, the samples, an open note and a slim submit strip.
- **The bar on top:** the letters of the contest with your state, the timer, Note, My submissions, Standings, and the time left while a contest runs for you. It fades out and comes back at the top edge of the window.
- **The submit strip:** the editor in one row. **Expand** opens it in full. Paste code anywhere on the page, or drop a file.
- **Zen items:** the settings button in the bar picks what the bar and the page show, such as the rating and the tags.

| Key              | Does                                        |
| ---------------- | ------------------------------------------- |
| `Z`              | Zen on and off                              |
| `S`              | Goes to the submit strip                    |
| `[` and `]`      | Previous and next problem of the contest    |
| `Ctrl/Cmd Enter` | Submits                                     |
| `Esc`            | Closes the open editor. It never leaves Zen |
