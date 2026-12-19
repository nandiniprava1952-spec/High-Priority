# MCH Training Hub (PWA)

Installable web app built from the `mch_section_viewer_kobo` form: 32 training topics across 3 days,
PPTX/PDF links and a video gallery. Cover photo: `assets/cover.jpg`. App icon: `icons/`.

## Deploy on GitHub Pages
1. Create a repo (or use `High-Priority`) and upload **all files in this folder** to the root of `main`
   (keep the `.github` and `.nojekyll` files).
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push (or run the "Deploy PWA to GitHub Pages" action). Your app opens at
   `https://<user>.github.io/<repo>/`.
4. Open it on a phone: Chrome shows **Install app**; on iPhone use Share → Add to Home Screen.

## Where the content comes from
`data.js` holds the topics. Files (A1.png, A1.pdf, A1.pptx, videos…) are loaded from
`https://raw.githubusercontent.com/nandiniprava1952-spec/High-Priority/main/` (the `base` value at the top of `data.js`).
Change `base` if you move the files. Cover images load online and are cached as they are viewed;
PDFs, PPTX and videos always need internet.

## How updates reach users
The app checks for a new version when it opens, when the user comes back to it, and every 30 minutes
(logic in `update-kit.js`, which is the same file in all three apps).

1. **Update found** - a card appears at the top with a progress ring and percentage, "Downloading update…".
2. **Update ready** - at 100% it becomes "Update available" with **Update** and **Later**. *Later* hides the card until the next check.
3. **Installing** - *Update* shows a spinning ring, "Installing update…", then the app restarts on its own.
4. **After the restart** - "✔ Updated to the latest version".

**To release an update:** change your files, then bump the version name at the top of `sw.js` (`VERSION`, e.g. `mch-v10`).
That is the only thing phones look at. `update-kit.js` must stay listed in the file list at the top of `sw.js`.

## Offline mode
Every topic and video has a **⬇** button. Saved PPTX/PDF/MP4 files are
stored on the phone (Cache API) and served by `sw.js`, so they open with no internet. The **⬇** button in the top bar (next to Home) saves everything at once; when everything is already saved it opens the Offline page, where saved items can be removed.
Cache names: `mch-offline-v1` (your saved files – kept across updates), `mch-vN` (app shell, replaced on each update).

## Notifications
The strip above the search field (🔔 with View / Download latest icons) opens the Notifications list.
- Files live in the `notifications/` folder and are listed in `notifications/index.json`.
- **To publish a new notification for everyone:** just upload the file into the `notifications/` folder on GitHub. The app finds it automatically
  (title from the file name; date from the name if it contains dd-mm-yyyy, else the upload date). Deleting the file removes it from the app.
  Optional: add an entry in `notifications/index.json` for a nicer title, description and category.
  Phones check the list when the app opens, when it is reopened, and every 5 minutes – no version bump is needed.
- Anything not yet opened/downloaded on a phone is highlighted (glowing strip, red badge with the count, **NEW** tag). Opening or downloading a file marks it read; **Mark all read** clears the rest.

## Adding videos
Upload an `.mp4` (or `.webm`) into the `videos/` folder on GitHub. It joins the Video Gallery automatically (title from the file name).
To show a video under a topic, start its file name with the topic number: `T7_My_Video.mp4` (Topic 7), or `T7-13_My_Video.mp4` (Topics 7 and 13). Without a prefix it appears under *Other videos*.
For a cover picture, upload a `.png`/`.jpg` with the **same name** (My_Video.mp4 + My_Video.png).
GitHub's website accepts files up to 25 MB; for bigger videos (max 100 MB) use GitHub Desktop or git, or compress the video first.

## Day 3 – Skill Station
Folder `skillstation/` holds the Skills Lab evaluation forms (from the Daksh Skills Lab Facilitator manual, one PDF per skill) and the IEC job aids (one PDF of the related posters per skill, plus the complete 42-poster set).
Topics are defined in `data.js` (day id `day3_skills`). Each topic shows its **IEC Job Aids** first, then its **Evaluation Form**; the last topic holds the complete sets.

## Other Trainings
Files live in `othertrainings/<course>/` (PDF + PPTX + cover .jpg per item) and are listed in `data.js` (day id `other_trainings`).
The header "save everything" button skips this tab because of its size; each topic still has its own save-offline button.

## Creating a NEW topic from the presentations/ folder
If the number after `T` is not used yet (the app has 1-70), the file becomes a new topic with that number,
shown under **Other Trainings**. Add a letter after the number to choose another tab:
`M` Maternal, `N` Newborn, `P` Programs, `S` Skills, `O` Other Trainings (default).
Example: `T71_Neonatal_Jaundice.pptx` -> new Topic 71 in Other Trainings; `T72P_Data_Quality.pptx` -> new Topic 72 under Programs.
