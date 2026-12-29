# vault-to-site

An [Obsidian](https://obsidian.md) plugin that builds the notes you choose into a website to read them: one zip archive, with an `index.html` in it that you open with a browser. Every note is drawn as Obsidian draws it in reading view, and the site shows them with a look of its own, light and dark. It cannot be edited.

- **It opens from a file.** Unpack the archive and double-click `index.html`: no server, no network. The same files also work on a web server or on GitHub Pages as they are.
- **You choose what goes in.** Tick folders and notes in a tree, leave notes out or take in only some of them by their path or by a property, with regular expressions for both. Pictures and other files are not chosen: they come with the notes that use them.
- **Nothing gets in unseen.** Before a build you look over the list of every note that goes in, and of what was kept out and why. Only the command that builds with the saved settings has nobody to look: it goes by those settings.
- **It runs on a phone.** A build is one file that you can share from there.
- **A note can be saved as a PDF.** A button of the site makes it in the browser of the reader, with no print dialog and no server: text that can be searched, headings kept with what follows them, and no picture, formula or row of a table cut by the end of a page.
- **It can be locked.** With a password, every note, picture and file of the site is encrypted, and the site asks for the password before it shows anything. Without one, nothing is locked.

## Requirements

- Obsidian 1.12.3 or later, on a computer, a phone, or a tablet. Which versions are tried, and how a new one is: [COMPATIBILITY.md](COMPATIBILITY.md).
- To build from the command line, and for the tests: owpr 0.5.0, with Obsidian 1.12.7 or later. What a new version of either can break: [What it rests on](#what-it-rests-on-and-what-a-new-version-can-break).

## Install

vault-to-site is in the community plugin directory of Obsidian.

1. In Obsidian, go to **Settings → Community plugins**. If community plugins are still turned off, turn them on.
2. Select **Browse** and search for **vault-to-site**.
3. Select **Install**, and then **Enable**.

Obsidian tells you when there is a newer version, and installs it for you.

### By hand

1. From the [latest release](https://github.com/somebodil/vault-to-site/releases/latest), take `main.js`, `manifest.json` and `styles.css`.
2. Put them into a folder `.obsidian/plugins/vault-to-site/` in your vault. `.obsidian` is a hidden folder: a file manager shows it only when it is told to show hidden files. On a phone, a file manager or the app you sync with can do this.
3. In Obsidian, under **Settings → Community plugins**, turn Restricted mode off if it is on, then turn **vault-to-site** on. Start Obsidian again if it is not listed.

To update, replace the three files with the ones from a newer release and start Obsidian again.

The files of a release are built by GitHub from the commit of its tag, and carry a signed statement of that: `gh attestation verify main.js --repo somebodil/vault-to-site` checks it.

## Getting started

1. Run the command **vault-to-site: Build a site**, or tap its icon in the ribbon.
2. Tick what goes into the site, and choose **Look over**.
3. Read the list, and choose **Build**.
4. The site is the archive `vault-to-site.zip` in your vault. Unpack it and open `index.html` with a browser. On a phone, open or share the archive from the app that shows the files of the phone. The archive holds a `README.txt` for the one who gets it: how to open the site, and how to put it on the web. For the web, see also [Putting the site on GitHub Pages](#putting-the-site-on-github-pages).

## The archive, or a folder

Under **Written as** you choose what a build writes, and where, from the root of the vault:

- **Zip archive** (to begin with, `vault-to-site.zip`): one file. The archive of the build before gives way only when the new one is whole: a build that is stopped or fails leaves it as it was. A file with that name that is not an archive of this plugin is not written over: the build is refused, and you choose another name or remove the file. An archive is known by what it holds, as a folder is, so the one of the build before is read once to look. The same holds for a file that comes to that name while the site is built.
- **Folder** (to begin with, `.vault-to-site`): the same files, unpacked. The site is written elsewhere and moved to its place at the end, so here too the site of the build before stays as it was when a build is stopped or fails. Moving in, a build takes away the site of the build before and nothing else in the folder, so a folder that is also a copy of a repository keeps its `.git`. A folder with files in it is written to only when it holds a `vault-to-site.json` that this plugin wrote. Any other folder with files in it is refused. So is a build when a file of yours lies where an extra file is to go: remove it, or give the extra file another path. A path with a part that is `.` or `..` is refused, for the folder and for the archive. Obsidian does not show a folder whose name starts with a dot, so the pictures of the site do not turn up among those of your vault.

While a site is built, it lies in `.vault-to-site-cache`, a folder at the top of the vault that Obsidian does not show, in a folder of its own with a name that is drawn by chance for each build. Every build empties `.vault-to-site-cache` before it starts and takes it away when it ends, so what a build that broke off left there is gone with the next one. Keep nothing of yours in it, and choose another place for a site. A site that is whole is moved from there to its place. Where it cannot be moved, as onto another disk that a link in the vault leads to, it is copied, which takes longer. Two builds in one vault at the same time, as one in Obsidian and one by a program, do not go together: the one that starts later empties the folder under the other, which fails and leaves its site of before as it was.

What lies where a build writes is never part of a site. A build goes by the place in the settings and by what it finds there. An archive or a folder that you rename or move away is put aside: the next build writes a new one where the setting says. What you put aside is a file like any other from then on, and goes into a site only when a note uses it: mind that an archive of before holds the notes that were in the site then. When you rename a folder above the place, the setting follows.

If you sync the vault, keep it out of the sync: with git, add `vault-to-site.zip`, `.vault-to-site/` and `.vault-to-site-cache/` to `.gitignore`.

## Locking the site with a password

**Lock with a password** in the dialog is empty to begin with: the site is not locked, and everyone who has it can read it. With a password, the build locks the site, and the site asks for the password before it shows anything. It still opens from a file, with no server.

- **What is locked:** the text and the properties of every note, the names of the notes, files and folders, the links between them, the text to search in, every picture and other file, a file at a path of its own, the style sheet of the formulas, and the CSS snippets with the fonts written into them. A file at a path of its own is no longer at that path, where everyone could read it: the site shows it from its list of files, after the password. The page says nothing of the vault, not its name either.
- **What is not locked:** the script, the style sheet and the font of the site and the licenses, which hold nothing of the notes; how many notes and files there are, and how large each is; the version of the plugin.
- **How it is locked:** each file by itself with AES-256-GCM, with what a browser has for it (Web Crypto) and nothing of the plugin's own making. The key is made of the password by PBKDF2 with HMAC-SHA-512, a salt of 32 bytes and 1,000,000 rounds, so each guess at the password costs that work. A file opens only at its path, and a file that was changed does not open. The names of the files in the site are made of their paths with a key, so nobody can try whether a path they think of is in the site. A key of 256 bits and these hashes are held to stand against a quantum computer too: nothing here rests on RSA or elliptic curves.
- **The password is what is left to guess.** Everyone can get the files of a site on the web and try passwords on their own computer, as fast as they can pay for. A password has to have 12 letters or more, and should be much longer than that, or drawn by chance: five or six words that have nothing to do with each other, or 20 letters and digits from a password manager.
- **There is no other way in.** A site whose password is lost cannot be opened. Build it again from the vault.
- **Remember on this device** is on when the site asks. The browser then keeps the key the password gives, which opens this site and nothing else, until the reader locks the site again: **Settings**, **Lock this site**. With it off, the key is kept for the tab, and the next tab asks again. The password itself is not kept.
- **The same notes give the same locked files,** as long as the password and the salt stay. The salt is made when the password is first typed and kept with the settings, so a commit of a locked site shows only what has changed. Another password, or another salt, changes every file.
- **The password is kept in the settings of the plugin,** in `.obsidian/plugins/vault-to-site/data.json`, as it is typed. Keep that file out of what you share.
- **On the web the site needs `https`.** A browser gives a page from `http` nothing to open the lock with, and the site says so. GitHub Pages serves `https`. A page opened from a file has it.
- **A PDF is not locked.** A reader who has opened the site can save a note as a PDF, and whoever is given that file can read it. To have no such button, leave **Save as PDF, by path** and **by property** empty.
- **What was public stays public where it is kept.** A repository keeps the site of before in its history: locking the next build does not take that back.
- **A locked file is a third larger,** as it is written as text, and it is opened in the browser as a whole: a file of 85 MB opened in the browsers it was tried in, but a phone may not have the room.

## Building with the saved settings

A build that nobody looks over, as on a build server after a push, has nobody to look at a dialog. The command **Build a site with the saved settings** opens none: it builds the site at once with what the plugin has saved in the vault, in `.obsidian/plugins/vault-to-site/data.json`, and says in a notice what goes in, how far it is and what came of it. Anything that can run a command of Obsidian can run it, and can put the settings of the build in that file before.

**A program that runs Obsidian** calls `window.vaultToSite.buildSaved()` in the page of Obsidian in place of the command, as with `obsidian eval` of the command line of Obsidian. It builds as the command does, and gives back a promise of what came of it: kept with the words of the notice when the site is built, broken with why when it is not. The function is there while the plugin is on, and only then.

**A build waits until Obsidian has read the notes.** Right after Obsidian starts, it has not read every note yet, and a note that is not read has no properties that are known: it would stay out. So the command and the function wait for that first, at most ten minutes.

Without that file, as in a fresh copy of a repository that does not hold it, the build goes by the settings the plugin begins with, which still leave out `type: private` and `publish: false`. Where nothing is ticked, the whole vault goes in, and where no place is named, the site is an archive `vault-to-site.zip` in the vault. It is better to say what goes in by a property that every note of the site must have. Then a new note does not go in only because it is there:

```json
{
  "ticks": { "on": [""] },
  "only": "publish: true",
  "format": "folder",
  "folder": "_site"
}
```

The file holds the settings of the dialog under the names `ticks`, `exclude`, `properties`, `include`, `only`, `extra`, `snippets`, `pdf`, `pdfProperties`, `format` (`zip` or `folder`), `zip`, `folder`, and for a locked site `password` and `salt`. A name that is not in it is as the plugin begins with.

- **`ticks`** has the lists `on` and `off`: paths from the root of the vault, where `""` is the whole vault, and `Private/` and `/Private` mean `Private`. A path that is no folder and no file of the vault makes the build fail and is named. A path that is in both lists is left out.
- **No setting is passed over.** A name in the file that is not one of those above, or a value of the wrong kind, as a list where text is read, makes the build fail and is named. So does a file that is not JSON.
- **`pdf`** and **`pdfProperties`** name the notes a reader can save as a PDF, as **Save as PDF, by path** and **by property** do. Without `pdf`, it is every note: `"pdf": ""` with no `pdfProperties` leaves the button and what makes a PDF out of the site.
- **`password`** locks the site, as in the dialog. **`salt`** is 16 bytes or more as base64: give the same one each time, with the same password, and what has not changed stays the same file. Without it, the build makes a new salt, saves it in the file, and says so. Keep the password out of a file that is shared: a build server has a place for secrets.
- **A note that cannot be drawn makes the build fail,** before the site takes its place. The archive or the folder of the build before stays as it was.
- **A part that did not arrive in time,** as a diagram or the block of a plugin, does not: what came of the build says which notes had one (see [How a note is drawn](#how-a-note-is-drawn)).
- **A build that fails** says why in its notice, and the promise of `buildSaved()` is broken with that error. A command of Obsidian gives nothing back: a program that has to know calls the function.

## What the site has

- **The files** on the left, in folders, as in the file explorer
- **The note it opens with**: a note called `index` at the top of the site, as a web server opens `index.html`. Without one, the first note at the top of the list, in the order of its names.
- **The note** in the middle, as Obsidian draws it in reading view: callouts, tables, code, formulas, diagrams, embeds, footnotes, properties
- **The outline, the backlinks and the graph** of the note on the right: the note with the notes it links to and the notes that link to it
  - **The outline folds** as in Obsidian: the chevron before a heading folds the headings under it, and the button beside the title folds or opens them all. Folded all, the outline stays so for the next notes, and the browser keeps it, until a heading is opened again.
- **The graph of the whole site**, from a button above the note. It can be moved and sized; the note under the pointer shows its name and its links, and a click opens it.
- **The note of a link** in a small window while the pointer rests on the link, as the page preview of Obsidian
- **Headings that fold**, with the chevron before a heading
- **Diagrams that zoom**, as in Obsidian: a Mermaid diagram that is drawn smaller than its size, to fit the note, has buttons to zoom in, to zoom out and to go back. A zoomed diagram moves with the mouse or a finger. `Ctrl` or `Cmd` with the wheel, two fingers, a double click, and `+`, `-`, `0` and the arrows on a diagram that has the focus zoom it too. The buttons show and hide as the width of the window changes.
- **Go to file**: the notes and files of the site by their names, as the files on the left have them. Press `Cmd+Shift+P` on a Mac, `Ctrl+Shift+P` elsewhere, or the button above the files. A query with a slash, as `systems/dns`, looks at the folders as well.
- **Find in files**: every line of every note that has a text, with its note and its number, and under them the lines around the one that is selected. Press `Cmd+Shift+F` on a Mac, `Ctrl+Shift+F` elsewhere, or the button above the note.
  - **Only words are searched,** as the note shows them, and its properties. A picture, a formula or a diagram has none, and nothing of it is shown or loaded: the results and the lines around them are text.
  - **Match case** (`Alt+C`, `⌥C` on a Mac) and **regular expressions** (`Alt+R`), tried on one line at a time and aware of Unicode. A pattern that is not valid turns red and says why. **Paths to leave out**, as regular expressions separated by commas, under the query: the browser keeps them.
  - `Enter` opens the note at the line, marked, and `Cmd+Enter` (`Ctrl+Enter` elsewhere) or the middle button in a new tab. A property that is found opens its note at the top. The first 100 lines are listed and all of them are counted: `100 / 4192`, and `100 / ...` while the search goes on.
  - **A part at a time.** The text of a large site comes in parts. The search looks at the parts that are there, in their order, a few milliseconds at a time, and shows the first lines at once; a part that arrives is searched when it is there. A key that changes the query drops the search, and a query typed on looks only at the notes the one before found. A regular expression that takes more than a second in one note is given up, with the note named.
- **A link to lines of a note**, as on GitHub: `#/<id>:L12` for one line, `#/<id>:L12-L20` for several. A line is a line as the site shows the note, not a line of its Markdown: a paragraph up to a line break, a heading, an item of a list, a row of a table or of a block of code, a picture, a formula or a diagram. The number of every line shows at the left of the note, in the room the note has there; on a narrow window, as on a phone, the note is moved right as far as the numbers need. A click on a number copies the link to that line, and a click with `Shift` the link to the lines from the one clicked or marked before. A link marks its lines, opens the headings and callouts that fold them away, and brings them a third down the window.
- **The two sides are as wide as the reader makes them** on a wide window, as in Obsidian: the pointer, or a finger, drags the edge between a side and the note, and a line shows the edge while the pointer rests on it. A side is from 200 to 600 pixels wide, and no wider than 40 percent of the window, so the note keeps room between the two. A double click on the edge gives the side its width as it comes, 272 pixels; with the focus on the edge, the arrow keys move it 16 pixels. The browser keeps the widths. Before 0.2.22, both sides were 272 pixels.
- **The two sides open and close by keys** as by their buttons: `Ctrl+Shift+[` the files, `Ctrl+Shift+]` the outline, the backlinks and the graph. It is Ctrl on a Mac too: with Cmd, Shift and a bracket a browser goes to another tab.
- **Settings**, from the button at the bottom left: **Font size**, **Readable line length**, **Lock this site** in a locked site, and the keys of Go to file, Find in files and the two sides, as the hotkeys of Obsidian are set. The browser keeps them for the site. A key that was set for the search before 0.2.2 is the key of Find in files.
  - **Font size** is the size of the text of the notes, with a slider from 10 to 30 pixels, as the setting of Obsidian under Appearance: 16 until the reader moves it. The headings, the code and the properties grow and shrink with it; the files, the dialogs and the rest of the page keep their size. Before 0.2.21, the text was 17 pixels, and the reader could not change it.
  - **A note is as wide as the window lets it be** until the reader turns Readable line length on, whatever Obsidian had when the site was built. On, a note is no wider than 720 pixels. Before 0.2.3, a site took the setting from Obsidian, and the reader could not change it.
- **Dark and light**, as the device of the reader is set, and changing with it, until the reader chooses one with the button above the files: the browser keeps that
- **Save as PDF**, from the button above the note: the file comes at once, named after the note ([Saving a note as a PDF](#saving-a-note-as-a-pdf))
- **An address for every note**, so the back and forward buttons of the browser work, a note that you come back to is where you left it, and a note, a heading or lines can be bookmarked

On a narrow window, as on a phone, the two sides lie under the note, and the note moves aside for them: by their buttons, or with a finger. A finger that moves the note to the right uncovers the files, one that moves it to the left the outline, and the other way covers them again. The note follows the finger, and where it is let go decides: past the middle, or flicked, and the side stays open. A wide table or a block of code is still moved sideways inside itself. In Safari on an iPhone, a finger that starts at the very edge of the screen is Safari's: it goes back a page.

## Saving a note as a PDF

The button **Save as PDF** above a note makes a PDF of that note and saves it, as `<name of the note>.pdf`. It is made in the browser of the reader when the button is pressed: nothing is made when the site is built, nothing is sent anywhere, and no print dialog opens. It works the same in a site that is opened from a file.

- **The note, and nothing around it,** on A4, in the light look of the site: the name, the properties, unless the reader has folded them, and the text, with the callouts, headings and lists that are folded on the page opened. The text can be searched and copied, links lead where they lead, and the headings are the bookmarks of the PDF. A video, a sound or a PDF in the note is its name.
- **Where a page ends.** A heading stays with what follows it. A chapter that has room on one page is not cut, when that does not leave the page before it mostly empty. A longer one is cut between paragraphs, items of a list, rows of a table or lines of code. A picture, a formula, a diagram and a callout that has room on a page are not cut; a picture or a diagram may be made a little smaller, to stay with its heading or to leave no page half empty. A table that goes on has its head again on the next page, and one wider than the paper is made smaller.
- **While it is made,** the button shows how far it is, and pressing it again stops it. A note of 15 pages took 1 to 7 seconds, one of 170 pages 8 to 21 seconds, and the tab about 1 GB of memory meanwhile, which an older phone may not have.
- **A link that saves:** `#/<id>:pdf` opens the note and saves its PDF at once, as `https://example.org/notes/#/<id>:pdf`. A browser may ask the reader before it saves a file that a link started.
- **Which notes.** To begin with, every note has the button. **Save as PDF, by path** takes regular expressions, separated by commas, as the rules for paths below: `.` is every note, `^Guide/` those of a folder, and empty none. **Save as PDF, by property** takes one property a line, as `pdf: true`, and a note with one of them has the button as well. These rules only give the button: what is in the site, they do not change.
- **What it adds to a site:** about 3 MB, in `app/` (`pdf.js`, `pdf-font.js` and two small pages), however many notes there are, or 2.2 MB in an archive. When both settings are empty, or name no note of the site, nothing of it is there. A reader loads none of it before the button is pressed, and then 240 KB from the web, once: the 2.7 MB of `pdf-font.js` are only for a site that is opened from a file.
- **Pictures in a site opened from a file.** A browser does not let a page that is opened from a file read a picture. So a site built as an archive holds a second copy of each picture of these notes, in `data/p/`, a third larger than the picture. A site built as a folder holds none, as it is meant for the web: opened from a file, its PDFs have the name of a picture in its place, and the site says so. A picture from the web that its server lets no other site read is its name, too.
- **Nothing of the device is in the file:** no address of a file, no name of a user, no date. A link to another note of the site leads to the site on the web, and is only its words when the site is opened from a file or from a server at home.
- **In a locked site,** the button is there once the site is opened, and the PDF is not locked.

The PDF is written by the plugin's own code, without a library for PDFs: the browser lays the note out as wide as the paper, and each line, box and shape is written into the PDF where the browser has it. Code is in JetBrains Mono, as the font of the device cannot be read, and the rest in the font of the site. A sign that neither has, as an emoji, and a word of Arabic, is a picture of what the device shows, and can still be searched.

## Browsers

The site is made for these browsers, and tried in them:

- **Chrome, Edge and the other browsers built on Chromium,** from version 123, on a computer and on a phone
- **Safari,** from version 18, on a Mac, an iPhone and an iPad

The script of the site is built for these versions, and its style sheet uses what they all read: colors mixed with `color-mix()`, rules with `:has()`, and the blur of `backdrop-filter`. Other browsers, as Firefox, may show the site as well, but it is not made for them. A PDF of a note was made in Firefox too.

**A PDF on a phone or a tablet** is a link that opens it in the viewer of the browser, which shows all of it. Their browsers draw a PDF inside a page badly: Safari on an iPhone draws only its first page, cut to the size of its frame. On a computer the PDF is also shown in the page, under the link.

## Choosing what goes in

These decide, in this order. A rule always wins over a tick, and a rule that leaves out wins over one that takes in.

1. **The ticks.** A ticked folder takes in everything inside it, also what you add later. Take the tick off a folder or a note inside it to leave that out. What is left out stays left out when you rename or move it in Obsidian. A rename that Obsidian does not see, as one that a sync brings, is not followed, and the note is ticked again under its new name. The dialog names the old path, so that you can take the tick off again.
2. **Leave out by path.** JavaScript regular expressions, separated by commas. A path that one of them matches stays out. Upper and lower case are the same.

   - `^Archive/`: everything in the top-level folder `Archive`
   - `(^|/)_templates/`: every folder called `_templates`, however deep
   - `^Archive/, \.pdf$`: the folder `Archive`, and every PDF

   A comma is part of a pattern when it is escaped (`\,`), inside square brackets, inside a group, or inside a quantifier (`{1,3}`). **A pattern that is not a valid regular expression stops the build** until you correct it or take it out: a rule that does not work keeps nothing out. `*.png` is such a pattern; write `\.png$`.

3. **Leave out by property.** One property a line, as `key: value`. A note that has one of them stays out. To begin with these are `type: private` and `publish: false`. A key alone, as `draft:`, is every note that has that property, whatever it holds.

   **A value between slashes is a regular expression,** as in the rule for paths: the note stays out when the expression finds something in what the property holds. Upper and lower case are the same. Of a property that is a list, each item is tried by itself. Letters after the last slash are flags: `i`, `m`, `s` and `u` are taken (`i` changes nothing), and any other letters there make the line one that does not work.

   - `type: /^(private|meta)$/`: a note whose `type` is `private` or `meta`
   - `tags: /^draft/`: a note with a tag that starts with `draft`
   - `status: /wip/`: a note whose `status` has `wip` somewhere in it

   A value is read as an expression when it starts with a slash and ends with a second slash, or with a second slash and letters after it. So `a/b/c` and `//` are plain text, but `/usr/bin` is read as an expression with the flags `bin`, which does not work: write it as one, `/^\/usr\/bin$/`.

   A pattern that is not a regular expression, or a line that is not a property, keeps nothing out. The dialog says which one it is, and no site is built until it is corrected or taken out.
4. **Take in only by path.** Regular expressions, separated by commas, written as under **Leave out by path**. When there is one, a ticked note goes in only when one of them matches its path; a rule that keeps a note out still wins. Empty to begin with: then every ticked note goes in. With the whole vault ticked, `^Guide/, ^Notes/20\d\d-` takes of it the folder `Guide` and the notes of `Notes` that start with a year.

   Only notes are asked for a pattern. A picture or another file goes in with the note that uses it, wherever it lies.
5. **Take in only by property.** One property a line, as `publish: true`, with a value between slashes for a regular expression as above. When there is one, a ticked note goes in only with such a property; a rule that keeps a note out still wins. Empty to begin with: then every ticked note goes in. This is the rule for a site that is built with the saved settings: see [Building with the saved settings](#building-with-the-saved-settings).

6. **Put a file at a path of its own.** One file a line, as `Resume.pdf: Papers/Resume.pdf`: the file of the vault after the colon goes into the site under the path before it, here at its top, where its address stays the same from build to build. Such a file is named one by one, by its whole path, and goes in whatever the ticks and the other rules say, also from a folder that a pattern keeps out. A note cannot be named: a note goes in only as a note. Nor can a canvas or a base, a path where the site itself writes, as `index.html`, or two paths of which one lies inside the other, as `a` and `a/b.pdf`. The step **Look over** lists these files, and a line that names no file of the vault stops the build.

   In the site, such a file is in the list of files on the left, under the path before the colon, and opens there as a file that a note uses does: a PDF in the middle of the page, under a link that opens it alone. The path in the vault does not show. A note of the site that links to or embeds the same file leads to that path, and the file is in the site once.

**A note whose properties are not known always stays out,** whichever rules are set: one that Obsidian has not read yet, as right after it starts, and one whose properties have a mistake in them, so that Obsidian shows them as text. A rule may be meant for such a note, and it cannot be checked. The step **Look over** lists these notes.

**Ticks are for notes.** A picture or another file that is not a note is never chosen by a tick, and it is not in the tree. It goes into the site when a note of the site uses it, and only then. So ticking the whole vault does not put the pictures of a private note into the site, nor a file that lies in a folder of private notes and that no note links to. To have a file in the site, link to it or embed it in a note of the site.

In the tree, a ticked note that a rule keeps out is crossed out, with the rule beside it.

## What keeps a note out of the site

A note that is not part of the site leaves nothing in it:

- It is not in the list of files, not in the search, and not among the backlinks.
- **An embed of it is empty,** also an embed inside an embedded note. The build draws an embedded note from the note itself, and draws nothing of one that is not part of the site: the site says "Not part of this site" in its place.
- **A link to it leads nowhere.** The words the link shows stay, because they are part of the note that has the link: a link written without other words shows the name of its note. Where the link led is removed, and the search finds only the words that show.
- **Its pictures stay out with it,** unless a note of the site uses them too.

The same holds for what reaches the site without being drawn by Obsidian: a link in a property or in a heading is shown as its words. An address that opens Obsidian (`obsidian://`) is taken out, because it holds the name of the vault and the path of a note. What is written as HTML in a note keeps an address (`href`, `src`, a picture in a `style`) only when it leads to the web, to a place on its own page, or to a file of the site.

The step **Look over** lists the links and embeds that are cut: those that Obsidian knows as links. An address written as HTML is taken out without being listed.

**A build is what you looked over.** If the vault changes between the list and the build so that other notes or files would go in, the build is not done, and you look again.

**A name can still show.** The build cannot know every way a name gets onto a page: the words of a link, a sentence that mentions the note, or what another plugin writes when a note is drawn, such as a query that lists notes. So after a build, the words of every page are looked through for names, and the dialog says which name shows where. The names are those of the notes that are left out by path or by property, and of the notes whose properties are not known, ticked or not. Not looked for: the name of a note that is out only because it is not ticked or lacks what a rule to take in asks for, and a name shorter than three signs. It changes nothing: whether a name may show is for you to say.

## Putting the site on GitHub Pages

A site that is built as a folder (**Written as**), or an archive that is unpacked, is ready for it: every address in it is relative, and it has the `.nojekyll` file that GitHub Pages needs to serve all of it. Put the content of the folder into the repository or the branch that your pages are served from. A build of the same notes gives the same files, so a commit of the site shows only what has changed.

**A site on GitHub Pages can be read by everyone,** unless it is locked with a password: look over the list before you build for it. A locked site can be put there too, and only those who have the password read it.

The site loads a note, and the text to search in, through a frame that is not seen. A web server that forbids every page to be shown in a frame, with `X-Frame-Options: DENY` or `Content-Security-Policy: frame-ancestors 'none'`, keeps the notes from loading. GitHub Pages does not do that. On a server of your own, allow frames from the same origin: `SAMEORIGIN`, or `'self'`.

## How a note is drawn

**Obsidian draws the Markdown of a note,** as it does in reading view: paragraphs, lists, tables, quotes, and what a plugin draws for a block of code in its language, as a Mermaid diagram or the table of a query. What is Obsidian's own in a note, it draws in ways it does not promise to keep. So the build draws that itself, from what Obsidian says of the note, its metadata, and from the text of the note: links, embeds, tags, footnotes, callouts, tasks, formulas, and code with its colors. Each has the class names of the reading view, and looks as it does in Obsidian. What another plugin changes in these as Obsidian draws them is not in the site. Before 0.2.16, the site took all of a note as Obsidian drew it.

- **Formulas are drawn by the plugin,** with the MathJax it carries, as SVG: they need no font, and look the same wherever the site is built. A formula is found where Obsidian finds one, and a `\newcommand` holds for the rest of its note and for the notes it embeds. The plugin is about 5 MB, most of it MathJax and the font of the site.
- **A line break in a paragraph breaks the line,** as Obsidian shows it as it comes: **Strict line breaks**, under **Editor**, does not count. Before 0.2.16, the site followed it.
- **An embed of a note in itself,** or in a note that it is embedded in, is a link to the note, and so is an embed more than five deep. Obsidian draws such an embed inside itself again, a few times over.
- **A reference link to a note,** `[words][x]` with `[x]: Note.md`, leads to the note, as a link of Markdown to a note does.
- **Callouts and the colors of code** can differ from Obsidian in small things. Where Obsidian lends no Prism that the plugin knows, code has no colors.
- **What a plugin draws for a block of code** is taken as it is when it stops changing, as a table of a query. A canvas, as a plugin draws a chart on, is the picture it shows by then, which is taken once it stays the same, two seconds at most. A block of which nothing at all has come in time shows its code. A canvas of a plugin is empty in a site before 0.2.19, and such a block an empty place.

## The look, and what is not of this plugin

**The site has a look of its own,** written for it in `app/viewer.css`: light and dark, as the device of the reader is set. A build copies no style sheet of Obsidian, of a theme or of another plugin, and none of their fonts: a theme changes Obsidian, not the site. A CSS snippet goes in only when you name it (below). A note is drawn with the class names of the reading view of Obsidian (above): the script of the site uses them, and the sheet of the site gives them their look.

**The text is set as in an Obsidian that is set as it comes,** in the font of the site: [Pretendard](https://github.com/orioncactus/pretendard), which the plugin carries as its author gives it and writes into every site as `app/fonts/PretendardVariable.woff2` (2 MB, every weight in one file, Latin and all of Hangul). A note has the numbers of Obsidian: text of 16 pixels in lines half as high again, a paragraph, a list or a block of code followed by room as high as a letter, a heading after one of them with two and a half times that room above it, and headings and the name of a note 1.618, 1.462, 1.318, 1.188, 1.076 and 1 times as large as the text, as heavy as Obsidian has them. Until the font has arrived, the first time a reader opens a site from the web, the text is shown in the font of the device. Before 0.2.21, a site had no font of its own and showed the font of the device, and its text was 17 pixels in lines higher than Obsidian's.

**Every note is drawn 1100 pixels wide,** the width of a window on a computer, in every build: with the dialog or without it, on a computer or a phone, whatever the size of the window of Obsidian, and with no screen. What is drawn to fit the width of a note, as a diagram is, so comes out the same wherever the site is built. Before 0.2.12, a build from the dialog drew the notes as wide as Obsidian showed a note then.

**A site is in English,** its page and its `README.txt`, whatever language Obsidian is set to: a site does not depend on the Obsidian it is built in. Before 0.2.13, both followed the language of Obsidian, and `README.txt` was in Korean when Obsidian was.

**The settings of the site are its own,** whatever Obsidian is set to: headings and lists fold, the lines along a list are shown, and so are the properties and the name of a note above it. A property shows the sign of its kind as its name and its value tell it: `tags` and `aliases` by their names, a list, a yes or no, a number, a date, a date with a time, and text. Before 0.2.14, the site followed what was set under Editor in Obsidian, and the kind a vault had set for a property; before 0.2.15, the name above a note followed what was set under Appearance.

**CSS snippets go in by their names, or all of them.** Under **CSS snippets** in the dialog, or as `snippets` in the saved settings, name snippets of the vault, separated by commas, as **Appearance** lists them: `wide-tables, fixed-cols`. Or write `*`, and every snippet goes in that **Appearance** lists: each `.css` file right in the folder of snippets whose name does not start with `.`, in the order of their names. They are read from the folder where Obsidian keeps snippets, as Obsidian says it, which is `.obsidian/snippets` up to 1.16.2, and the site has them in `app/snippets.css`, after its own style sheet, in that order. Which snippets are on in Obsidian does not count: a site does not depend on the Obsidian it is built in. A name that is not a snippet of the vault makes the build fail. Empty, the default, takes none. Obsidian says where its snippets are through a private API: where an Obsidian does not say, the site goes without them, and the build says so (see [What it rests on](#what-it-rests-on-and-what-a-new-version-can-break)).

- **With `*`, a snippet you put into the folder later goes into the next build,** also into one with the saved settings, which nobody looks over. The dialog lists them before a build.

- **A note keeps its `cssclasses`:** in the site, the view of the note has those classes, as in Obsidian, so a snippet written for them works there.
- **A snippet comes before the look of the site.** The site's own style sheet is in a cascade layer, and a snippet in none: where both say something of the same element, the snippet wins, however closely the site picks what it styles.
- **The colors and fonts of Obsidian by their names,** as `--text-normal`, `--background-primary`, `--font-text` and `--font-text-size`, with which a snippet paints, are those of the site, light and dark. The site's own style sheet does not use them: a snippet that gives one of them another value changes only what the snippet itself paints.
- **A snippet is written for Obsidian,** and the page of the site is not Obsidian: a rule for its editor, the panes of its sidebars or its tabs picks nothing in the site. The site's own parts that are like Obsidian's have their class names, so a rule for those picks them in the site too: the list of files (`.nav-file-title`, `.nav-folder-title`, `.tree-item-self`), the header of a note (`.view-header`), and the lists of **Go to file** and **Find in files** (`.suggestion-item`, `.prompt-input`). Look at the site after you name a snippet with such rules. What a snippet picks in a note, the site has, as the class names of the reading view stay on what Obsidian drew.
- **An address in a snippet** keeps working only when what it names is written into the snippet (`data:`): the site asks nothing of the web, and a file of the vault or of the device is not in the site. A sheet that a snippet takes in with `@import` is left out, and so are its comments. A large font written into a snippet is a file of the site, in `app/res/`; in a locked site it stays in the snippet, which is locked.
- **A snippet you did not write** belongs to its author: mind its license before you put a site with it where everyone can see it.

**What a site holds that is not of this plugin** is listed, with the whole text of each license, in `app/LICENSES.txt`:

- **Icons** of [Lucide](https://lucide.dev), as Obsidian has them (ISC License)
- **The zoom buttons of diagrams** follow [Pele](https://github.com/obsidianmd/pele), which Obsidian draws Mermaid diagrams with (MIT License)
- **Formulas:** the shapes of their signs, and the style sheet `app/math.css`, of [MathJax](https://www.mathjax.org), which the plugin carries and draws them with (Apache License 2.0)
- **The font of the site,** [Pretendard](https://github.com/orioncactus/pretendard) 1.3.9, `app/fonts/PretendardVariable.woff2` (SIL Open Font License 1.1, with the reserved font name Pretendard: the plugin carries it unchanged)

- **What makes a PDF of a note,** only in a site that has the button: the font of code, [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) 2.211 (SIL Open Font License 1.1), and what unpacks the fonts, of [brotli.js](https://github.com/devongovett/brotli.js) 2.2.0 (MIT License), which follows the Brotli of Google (Apache License 2.0)

**The plugin itself,** `main.js`, carries MathJax, and [mhchemparser](https://github.com/mhchem/mhchemParser) for the chemistry of MathJax (`\ce`), both under the Apache License 2.0, and Pretendard and JetBrains Mono, under the SIL Open Font License 1.1, with the part of brotli.js named above. Their notices are at the start of `main.js`, and the fonts are in this repository in `src/viewer/fonts` and `src/pdf/fonts`, with their licenses in `src/viewer/LICENSES.txt`.

**vault-to-site is not made by Obsidian,** nor endorsed or supported by it. Obsidian is named here only to say what the plugin works with.

**A site built before 0.2.6** holds copies of the style sheets that Obsidian had loaded, those of the app, of the theme, of the snippets and of the plugins, with their fonts. They belong to their authors: build such a site again before you put it where everyone can see it, and take the old files and their history away from there.

## Limits

- **A site is a picture of the vault at the time of the build.** What a plugin shows in a note, such as the result of a query, is as it was then. Every build draws every note again.
- **An archive is at most 4 GB and 65,535 files.** A larger site is built as a folder.
- **Canvases and bases stay out.** The site cannot draw them, and as plain files they would only carry the paths and the text they hold. An embed of one in a note is cut like a link to a note outside the site.
- **The search block and the base block of Obsidian are emptied.** A block that starts with `query` lists lines of other notes, and one that starts with `base` lists notes and their properties, whatever they are.
- **A link to a block leads to its note,** not to the block.
- **A site is written inside the vault,** because that is where a plugin may write on a phone.

## What it rests on, and what a new version can break

vault-to-site rests on two things: on Obsidian, in which it runs, and on [owpr](https://github.com/somebodil/ow-plugin-runner), which runs it from the command line, for its tests and for a build with nobody there. A new Obsidian can change a site that is built. A new owpr cannot: it can only stop the tests, or a build that runs through it. How the plugin is kept working with each new Obsidian: [COMPATIBILITY.md](COMPATIBILITY.md).

### Obsidian

Every version of vault-to-site needs Obsidian 1.12.3 or later (`minAppVersion` in `manifest.json`).

| What | Where | Promised by Obsidian | Obsidian | Risk with a new Obsidian | When it breaks | Found by |
| --- | --- | --- | --- | --- | --- | --- |
| The API for plugins: `Plugin`, `Modal`, `Setting`, `MarkdownRenderer.render`, `metadataCache`, `vault.adapter`, `getResourcePath`, `parseLinktext`, `workspace.onLayoutReady` and others | All of it | Yes, in `obsidian.d.ts` | 1.12.3 or later. The types are those of 1.14.4 | Low | When a part it uses is taken away, the plugin does not load: there is no other way | The type check, and the tests in Obsidian |
| Where a block of code, or a formula on lines of its own, starts and ends, also in lists and quotes | `source.ts` (`findBlocks`) | No | 1.12.3 or later | Medium | The note is laid out otherwise around the block | The tests: about 80 texts, compared with what Obsidian draws |
| A formula in a line, a callout at the start of a quote, and a footnote in a line | `source.ts` (`findMath`, `findCallouts`) | No | 1.12.3 or later. Obsidian 1.15 gives a footnote in a line as its words, without `^[` and `]`: the build takes it either way | Medium | A formula or a callout is drawn where Obsidian draws none, or stays as its text | The tests, for plain ones. Harder ones were compared by hand |
| What Obsidian draws looks so: a block of code is one `<pre>`, a task has an `<input type="checkbox">` first in its item, a heading is right inside the note, and a link is `a.internal-link` with `data-href`, or `a.tag` | `render.ts` (`drawCode`, `markTasks`, `nameHeadings`, `tidyOthers`) | No | 1.12.3 or later | Medium | A part stays as Obsidian drew it, and a link shows its words and leads nowhere | The tests |
| A diagram of `mermaid` is drawn as an `<svg>` | `render.ts` (`drawCode`) | No | 1.12.3 or later | Medium: when Obsidian takes a new Mermaid | The build waits about 4 seconds in which nothing changes, 30 at most, keeps what was drawn by then, or the code, and names the note | The tests |
| The Prism that `loadPrism` lends, with its `languages` and `tokenize` | `prism.ts`, `site.ts` | `loadPrism` only, not the shape of Prism | 1.12.3 or later | Low to medium: if Obsidian takes another Prism | Code has no colors | The tests |
| The names of the icons Obsidian has, which are those of Lucide (`getIcon`) | `site-format.ts`, `render.ts`, `kinds.ts` | No | 1.12.3 or later | Medium: Lucide renames icons at times | A button shows the first letter of its name, the button that copies code says "Copy", and a callout, a property or a triangle that folds has no icon | The tests |
| The address `getResourcePath` gives a file, up to its `?` | `render.ts` (`resourceMap`) | No | 1.12.3 or later | Low | A picture that a plugin, or HTML in a note, shows from the vault is left out. `![[picture.png]]` keeps its picture | The tests |
| Lists kept in the code: the icons of the kinds of callouts, the kinds of properties, which endings of files are pictures, sounds, videos and PDFs, the blocks `query` and `base` it empties, and the class names that themes and snippets look for | `kinds.ts`, `site-format.ts`, `site.ts`, `render.ts` | No | What Obsidian had when they were written | High: a new Obsidian may add to any of them. What that does is small | What is new looks as before: a new kind of callout has the icon of a note, a file of a new ending is a link, a new block of Obsidian's own stays as Obsidian drew it | Nothing: the tests do not know what is new |
| Where Obsidian keeps CSS snippets, as it says itself: `app.customCss.getSnippetsFolder()` | `snippets.ts` (`snippetFolderOf`, `chooseSnippets`), `site.ts`, `build-modal.ts` | No: a private API, not in `obsidian.d.ts` | 1.12.7, 1.15.1 and 1.16.2 have it, and say `.obsidian/snippets`. Tried with the latest every week | Medium: a private API can change in any version | The site goes without the snippets it names, or `*`, and the build says so. A build that names none is not touched | The tests: the snippets of that folder, taken with `*` |
| Which files of that folder are snippets, for `*`: those right in it that end with `.css` and whose names do not start with `.`, as Appearance lists them | `snippets.ts` (`chooseSnippets`) | No | 1.12.7 and 1.15.1 list them so | Low | The site takes other files of the folder than Appearance lists, or fewer | The tests: a hidden file, a file of another kind and one in a folder, all left out |

- **1.12.3 to 1.12.6** are promised, but not tried: owpr, which runs the tests, needs 1.12.7.
- **The types are those of Obsidian 1.14.4** (`obsidian` in `package.json`), but the lint refuses a part of the API that came after 1.12.3, the `minAppVersion` (`obsidianmd/no-unsupported-api`).
- **A private API** is used only where it is in this table, with a test of it and what the site does without it ([COMPATIBILITY.md](COMPATIBILITY.md)).
- **A phone** runs the same Obsidian, but no test runs on one.

### owpr

The tests run with owpr 0.5.0, pinned in `package.json`: a new owpr changes nothing until it is put there on purpose. A build you run through owpr yourself uses the owpr you installed.

| What | Where | owpr | Risk with a new owpr | When it breaks |
| --- | --- | --- | --- | --- |
| The function owpr calls: `window.vaultToSite.buildSaved()`, whose promise is kept when the site is built and broken with why when it is not. owpr calls it as soon as it is there | `main.ts` | vault-to-site 0.2.13 or later, with owpr 0.5.0. owpr 0.4 started the command **Build a site with the saved settings** instead, which vault-to-site has from 0.2.10 on | Medium: owpr is at 0.x, and 0.5 changed how it runs a plugin | The build is not called |
| Its options: `--vault`, `--trust`, `--run` with a folder or `owner/repo`, more than once and in that order, `--settings id=file`, `--args-file`, `--obsidian-version`, `--json`, `--no-vault-plugins` | `test/e2e.ts`, a build through owpr | `--run` and `--trust` from 0.5.0, which needs `--trust`. The others also in 0.4 | Medium | owpr refuses the option and ends with 2 |
| What `--json` prints: `ok`, `obsidian`, and in `calls` what each function gave back, in the order of `--run` | `test/e2e.ts` | 0.5.0 | Medium | The tests say "owpr gave back nothing to read", or one of them fails |
| `--settings` puts the file in place of the plugin's `data.json` for the run only, and puts back what was there | A build through owpr | 0.4 and 0.5.0 | Low | Settings are left in the vault, a password among them, or are missing |
| `owpr resolve-version`, and `.owpr` in the home folder, where it keeps Obsidian | `.github/workflows/obsidian.yml` | 0.4 and 0.5.0 | Low | Without the command the workflow fails. In another place, the cache is missed and a run is slower |
| `bin/owpr.js` in the package, run by its path | `test/e2e.ts`, `.github/workflows/obsidian.yml` | 0.4 and 0.5.0 | Low | The tests do not start |

owpr itself rests on Obsidian, from 1.12.7 on: a new Obsidian can stop owpr, and with it the tests and a build through it, while the plugin still works. What owpr rests on, and what a new Obsidian can break of it: [its README](https://github.com/somebodil/ow-plugin-runner#what-a-new-obsidian-can-break).

## What was tried, and what was not

- **Building on a computer** ran in Obsidian 1.15.1 on a Mac: a note that uses every kind of block Obsidian draws, 1000 generated notes in 4 to 5 seconds, 300 notes with four diagrams and two formulas each, in which every diagram was drawn, and 168 real notes with a file of 85 MB, as an archive and as a folder, which held the same files.
- **Building on a phone** ran in Obsidian 1.15.1 on an emulated Android phone: a vault of difficult cases (private notes, embeds inside embeds, properties with a mistake, a canvas, a base, notes with scripts, HTML and odd names), 168 real notes with 70 pictures, 1000 generated notes in 6 to 8 seconds, and a site of 51 MB, whose archive is written in pieces. The same notes built twice gave the same files, byte for byte.
- **The look** was compared with the reading view of Obsidian on the computer, block by block: the size of each block, the styles the browser works out for it, and its picture. First with a note made for it, then with 16 real notes under a font that a plugin loads and without a line of readable length: all 363 blocks are the same. Headings, text, lists, tasks, quotes, callouts, code, tables, formulas, six kinds of diagram, pictures, embedded notes and the properties are the same. What differs is what a reader cannot use: the buttons that remove a value or add a property, and a link that leads out of the site, which is shown as one that leads nowhere.
- **Renames, stops and refusals** were done in Obsidian on the phone: a folder with left-out notes renamed, a build stopped half way, a vault changed between the list and the build, a file of the user at the place of the archive.
- **The site** was opened in Chrome, in WebKit (the engine of Safari) and in Firefox, from a file and from a web server under a path, at the width of a computer and of a phone. From 0.1.8 on, it is tried in Chrome and WebKit as a computer, a phone (Pixel 7, iPhone 15) and a tablet (iPad): notes, search and a PDF, with no error of the script. A finger that moves the note aside was tried in Chrome only: WebKit on Linux lets no script make a touch.
- **A note and the text to search in come through a frame** from 0.1.9 on. A site of 153 notes, with a picture, a PDF, an embed, callouts and a footnote, was opened in Chromium and WebKit on a Mac as a computer, a phone (Pixel 7, iPhone 15) and a tablet, from a file and from a web server under a path: the files, notes, links and the back button, a link to a heading, headings and callouts that fold, the search, the graph, the preview of a link, dark and light. What the page showed was the same as with 0.1.8, element by element, with no error of the script. A site of 3001 notes opened as fast as with 0.1.8, and so did a note in it. The first search, which loads all 31 parts of its text, showed what it found after 0.3 to 0.4 seconds, against 0.15 before. A note whose file is missing says so after a second, and after five in Safari when the site is opened from a file.
- **Links to lines and the settings** from 0.2.0 on. A site of 169 real notes and a note made for it (properties, lists in lists, a table, code with an empty row, a folded callout, a picture, a formula, a diagram, a footnote, an embedded note) was opened in Chromium and WebKit on a Mac. In every note, the lines the browser counts were the lines the build counted for the search: 26862 lines, the same in both. Each line of the note made for it, and lines 3 to 6, were marked by their link; a line in the folded callout opened it; a picture and a formula were outlined. A click on a number and a click with `Shift`, a key recorded for the search and kept, a found line opened at its place, a phone and a site opened from a file were tried, with no error of the script. From 0.2.1 on, every line shows its number: each stood by its line, at its left, in a window that was wide, wider, narrow and the size of a phone, and after a heading was folded. A wide window kept the note where Obsidian puts it; a narrow one and a phone moved it right by 20 to 30 pixels, and no wider than the window. The 770 numbers of the longest note were drawn again in about 5 ms when the window changed its width. The keys of the two sides were tried as a Mac and as Windows, on a computer and on a phone, where one side opens at a time, with a key of the reader's and with the default taken away and put back.
- **Go to file and Find in files** from 0.2.2 on. A site of 192 real notes and a note made for it (a picture, a formula, a table, code, a folded callout, Korean, an emoji, a tag, properties) was opened in Chromium and WebKit on a Mac, from a web server and from a file, as a Mac, as Windows and as a phone. Each line that has the text was listed once, with the count the build's text gives; no empty line, as a picture is, was found, and no picture was in the dialog. Match case, a regular expression line by line, one that is not valid, a property, paths left out and kept, `Tab` between the inputs, a new tab, a query typed key by key, a tag that opens the search, and a key kept for the search before were tried, with no error of the script. A site of 3088 notes, whose text is 31 parts and 41 MB, was searched as GitHub Pages serves it: the first search showed its first lines after 27 ms in Chromium and 132 ms in WebKit, while the parts arrived, and was over after 0.6 seconds; with the text there, a search was over in 18 to 54 ms, and a regular expression that 48896 lines match in 0.2 seconds. No frame waited longer than 34 ms while a search ran, apart from 91 ms in WebKit while a part arrived, and a key was taken within 8 ms.
- **How wide a note is** from 0.2.3 on. A site of 37 notes, built from a vault where Obsidian has Readable line length on, was opened in Chromium and WebKit on a Mac, from a web server and from a file. A note took the whole width: 916 pixels of 980, and 1556 of 1620 in a wider window. The switch made it 700 pixels, the width Obsidian gives a line of readable length, and the note stayed so after the page was loaded again; `Space` on the switch made it whole again. In both widths each number of a line stood at the left of its line, and on a phone the note fit the screen either way, with no error of the script.
- **Diagrams that zoom and an outline that folds** from 0.2.4 on. Obsidian draws a Mermaid diagram with Pele, and Pele's script made its buttons work: the site had the buttons and not the script. A site of 128 notes, one of them with 13 diagrams, was opened in Chromium and WebKit on a Mac, at 1920, 1280 and 800 pixels and as a phone. At each width a diagram had its buttons exactly when it was drawn smaller than its size: 1, 9 and 13 of the 13, and none stuck out of the note. A diagram that had given way to its buttons at the width of the build took the width of the site. The buttons zoomed to at most three times the size, and back. A drag moved the diagram without following a link, and `Ctrl` with the wheel, a double click and the keys zoomed it. A wheel without `Ctrl` scrolled the note. On the phone a tap zoomed, and in the small window of a link the diagrams zoomed too. In the outline, a triangle folded its headings without moving the note, and the button folded all of them, also in the next note and after the page was loaded again. Opening one heading made the button fold all again, and a heading in the outline brought its heading in the note. There was no error of the script.
- **A locked site** from 0.2.5 on. A site of 129 real notes with 63 pictures and a PDF of 85 MB at a path of its own was built with the saved settings in Obsidian 1.15.1 on a Mac, with a password, in 6 seconds. No file of it held a name or a word of the vault. Built twice, it was the same files, byte for byte. It was opened in Chromium and WebKit, from a file and from a web server: it asked for the password, refused a wrong one, and opened with the right one in 0.4 to 0.8 seconds. The notes, the pictures in them, the PDF, whole, and the search came up, with no error of the script. It stayed open in a new tab with **Remember on this device**, asked again after **Lock this site**, and without remembering stayed open in its tab only. A site without a password was the same as before.
- **The look of the site's own** from 0.2.6 on. A site of 129 notes, one of them made for it (properties of six kinds, lists in lists, tasks, a quote, seven kinds of callout with one folded, code, a table, formulas, a diagram, a footnote) was built with the saved settings in Obsidian 1.15.1 on a Mac, and opened in Chromium and WebKit, light and dark, at 1440 and 1280 pixels and as a phone: the files, the outline, the backlinks and the graph at the side, Go to file, Find in files, the settings, the graph of the site and the note of a link. The same notes locked asked for the password on a page of its own, light, dark and on a phone, refused a wrong one and opened with the right one, with the formulas in their fonts. There was no error of the script. The style sheet of the site was compared with the one of Obsidian 1.15.1, rule by rule: no rule, and no run of declarations, is the same.
- **The font and the sizes of the text, and Font size,** from 0.2.21 on. The two notes of a site were built with the saved settings through the command line in Obsidian 1.15.1 on a Mac, and opened in Chromium and WebKit, from a web server and from a file, at 1440 by 900 pixels, as a tablet and as a phone. The font loaded in all of them; the text of a note was 16 pixels in lines of 24, the name of the note 25.9 pixels and a heading of the second level 23.4, as in Obsidian 1.15.1 set as it comes, and the files, the outline and the dialogs had the font too. Four steps of the arrow key on the slider made the text 20 pixels, the size stayed after the page was loaded again, and Restore default made it 16 again, with no error of the script. The end-to-end tests passed with Obsidian 1.12.7 and the latest.
- **The width of the sides** from 0.2.22 on. A site of two notes was built with the saved settings through the command line in Obsidian 1.15.1 on a Mac, and opened in Chromium and WebKit from a web server at 1440 by 900 pixels. The files, dragged 100 pixels to the right, were 372 pixels wide, and the outline, dragged 80 pixels to the left, 352; no words were chosen. Dragged far, the files stopped at 576 pixels, 40 percent of the window, and at 200. The widths stayed after the page was loaded again, a double click gave the files 272 pixels again, and two presses of the left arrow on the edge of the outline made it 32 pixels wider. In a window of 900 pixels the outline kept to 360. As a phone there was no edge to drag, and the files were as wide as before. There was no error of the script.
- **The keys of a Mac and of other systems** from 0.2.23 on. The site asks for the font of an Apple system to know whether Cmd or Ctrl opens the search. A site of two notes was opened in Chrome, WebKit and Firefox on a Mac: Cmd opened Go to file, Ctrl did not, and the dialog named Cmd. With the names of that font taken away, as they are nothing elsewhere, it was Ctrl. In Chrome and Edge on Windows 11, only the names of the font were tried: they are nothing there.
- **CSS snippets** from 0.2.15 on. Small vaults with two snippets, one of a real vault for a note with `cssclasses` and one made for it (a sheet taken in, a font written into it, an address on the web, a rule for a heading), were built with the saved settings through the command line in Obsidian 1.15.1 on a Mac, as an open site and as a locked one, and opened in Chromium and WebKit from a web server. The view of the note had its classes, and the next note did not; the rules of both snippets were in force, also where the site styles the same; the names of Obsidian's colors and fonts gave those of the site. The locked site did the same after the password, and kept the snippets and their font locked. A name that is not a snippet made the build fail, with the name. A site of 193 real notes, with formulas and diagrams, showed every element and its `::before` and `::after` with the same styles with and without the cascade layers, light. In the dialog, driven by script, the field kept the names it was given, and the step to look over counted and listed the snippets.
- **A PDF in a frame on a real iPhone** showed in Safari as its first page, cut to the frame. WebKit on Linux, where the site is tried, has no viewer of PDFs, so a phone gets the link alone. After each build of the difficult vault, every file of the site was searched for the names and the text of what was kept out.
- **In Chrome on the emulated phone** the site was loaded from a web server and read by script: it comes up in the layout for a phone. Touching it there was not tried, because the emulator stopped when a window of Chrome was touched.
- **A file at a path of its own** was built with the saved settings in Obsidian 1.15.1 on a Mac: a PDF from a folder that a pattern keeps out, put at the top of a site of 149 real notes, and served from there by a web server.
- **Taking in by path, and a value of a property as a regular expression**, were built with the saved settings in Obsidian 1.15.1 on a Mac, from a copy of a real vault of 244 notes. A pattern for paths took in the 41 notes it names with the pictures they use, and a pattern that leaves out won over it. A value between slashes gave the same site as the plain values it stands for, took a value in capital letters, and tried each item of a list. A pattern that is not valid stopped the run with its name, and nothing was written. The dialog was driven by script: it showed the count, the mark in the tree, the list in the step to look over, and it did not go on with a pattern that is not valid.
- **Building on Linux** ran with the saved settings in Obsidian 1.15.1 on arm64, with no screen: 142 real notes as a folder, and small vaults made for what a build refuses: an archive and a folder that are not the plugin's, a file where an extra file is to go, settings that cannot be read.
- **Notes drawn by the build** from 0.2.16 on. Obsidian 1.15.1 was asked, through what a plugin may use, where it finds formulas in about 100 short texts, and the build finds them there. A site of 193 real notes, with 1435 formulas, 137 blocks of code and 40 diagrams, was built in Obsidian 1.15.1 on a Mac with 0.2.15, which took what Obsidian drew, and with 0.2.16: every note had the same text to search and the same count of each part, from links to items of lists, and only the box around a diagram differed, which the site sets itself. A note made for it (callouts folded and not, a footnote referred to twice, formulas of every kind and one with a mistake, code in a list, embeds of a heading, a block and a picture, tasks, Strict line breaks on) was the same in both, apart from what this README says above. Open and locked, it was opened in Chromium and WebKit on a Mac: every formula was drawn, the callout folded and opened, each footnote and each way back led to its place, and code had its colors and its button.
- **The tests in a real Obsidian** from 0.2.19 on ([COMPATIBILITY.md](COMPATIBILITY.md)) passed in Obsidian 1.12.7 and 1.15.1 on a Mac: the texts of `test/cases.json`, which are hard to read, of which one differs on purpose, and a vault of every part the build draws itself, with a block of a plugin that draws on a canvas and one that draws nothing. Each answer for what Obsidian does not promise was taken out in turn, and the test of it failed. With Prism lent in a shape the plugin does not know, or not at all, the site was built, and only its code had no colors. From 0.2.20 on, they take the CSS snippets of the folder Obsidian names with `*`, in 1.12.7 and 1.15.1, and leave out the files of it that are not snippets. With that private API taken away, the site was built without the snippets and said so, and the test of it failed. From 0.2.24 on, they build a locked site right after its settings were written, and all of them passed in 1.12.7 and 1.16.2 on a Mac. From 0.3.0 on, they look for what makes a PDF as well, and passed in 1.12.7 and 1.16.2 on a Mac and on Linux. From 0.3.1 on, they try blocks of code and formulas in footnotes too, and passed in both on a Mac.
- **Saving a note as a PDF** from 0.3.0 on. A note made to be hard (properties, folded callouts in each other, a table of 60 rows and one of 14 columns, 90 lines of code, a formula and pictures wider and taller than the paper, diagrams, a sound, a video, a PDF, an embedded note and one that is not in the site) came out as 15 pages in Chrome 159, Edge 159, WebKit 27.2 and Firefox 162 on a Mac, and in WebKit as an iPhone 15 and an iPad and Chromium as a Pixel 7: from a web server and from a file, and from a locked site. Every page was looked at. Chrome and Edge gave the same file, byte for byte; WebKit lays some lines a little differently. In no file was an address or a name of the device, nor a word of a note that is not in the site. Diagrams of seven kinds came out as Obsidian 1.12.7 and 1.16.2 draw them, a CSS snippet had its say, and text in Arabic, Hebrew, Hindi, Thai, Chinese and Japanese read as on the page. The button was stopped half way and pressed again, and the link that saves was opened in a page nobody had touched. A note of 170 pages came out in 8 to 21 seconds. A phone was not tried as a device, only its browser as one.
- **What 0.3.1 mended** was tried against 0.3.0: both built an open and a locked site of the same 90 notes in Obsidian 1.16.2, and the files of the notes were the same but for what was mended. Both sites were opened in Chromium and WebKit on a Mac, as a computer, a tablet and a phone, from a web server and from a file: a callout and a tag in the preview of a link, the settings, the graph, the side of a narrow window, a PDF that is made and one that is stopped, and the password. Those that 0.3.0 failed passed in 0.3.1. Their pictures were compared, and the PDFs had the same size.
- **Not tried:** building in Obsidian on Windows, on an iPhone or an iPad, the output of plugins of others as Dataview, and moving the note aside with a finger on a real phone.

## Development

You need [Node.js](https://nodejs.org) 24 or later.

```bash
npm install
npm run dev     # rebuilds main.js on every change, but not for src/viewer and src/pdf: start it again
npm run check   # type check, lint, and tests
npm run build   # type check, then the main.js of a release
npm run e2e     # the tests in a real Obsidian, after npm run build
```

- `src/select` decides what goes into a site. It knows nothing about Obsidian, so its tests run with plain Node.js.
- `src/build` draws the notes, with Obsidian and with the MathJax of `math.ts`, and writes the site. `source.ts` finds in the text of a note what the build draws itself; it knows nothing about Obsidian either. The zip archive is written by `zip.ts`, without a library.
- `src/ui` holds the dialog.
- `src/pdf` makes the PDF of a note, in a frame of the site (`app/pdf.html`): `paper.ts` lays the note out as wide as the paper, `pieces.ts` and `pages.ts` find where the pages end, `paint.ts` says what is painted where, and `file.ts` writes the PDF. `woff2.ts`, `font.ts` and `truetype.ts` cut the fonts down to the letters a note uses. It is built on its own, as the script of the site is.
- `src/viewer` is the script of the site, which runs in the browser, with its style sheet, its font and the licenses it writes into a site. The script is built on its own and goes into `main.js` as text, and the font as base64.
- `test` holds the tests in a real Obsidian, which `npm run e2e` runs after `npm run build`, with [owpr](https://github.com/somebodil/ow-plugin-runner): `OBSIDIAN_VERSION` names the version, the latest without it. What they try, and why: [COMPATIBILITY.md](COMPATIBILITY.md).
- `src/lines.ts` counts the lines of a note. The build counts them for the search and the site for an address of lines, with the same code, so a line has the same number in both.

**How the site gets its notes.** `index.html` loads the list of what there is, `data/index.js`, as a script. A note (`data/n/<id>.html`) and a part of the text to search in (`data/s/<n>.html`) are each a small page that holds its content as JSON. The site loads one in a frame that is not seen when it is needed, and the script `app/frame.js` in that page hands the content over as a message (`loadData` in `src/viewer/dom.ts`). Why so:

- A page opened from a file may not read other files: `fetch` is refused there. Showing another file in a frame is allowed, from a file and on a web server alike.
- A page that adds scripts to itself while it runs is code that loads code, which the review of community plugins of Obsidian does not take.
- Only what is read is loaded: a large site opens as fast as a small one, and the browser holds the notes that were read last, not all of them.

To try a build, copy `main.js`, `manifest.json`, and `styles.css` to `.obsidian/plugins/vault-to-site/` in a vault.

## License

[MIT](LICENSE)
