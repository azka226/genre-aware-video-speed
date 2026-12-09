# Tutorial — add a self-developed (unpacked) extension to Chrome or Brave

This works for **any** extension folder that has a `manifest.json` in it —
here: `D:\005_projects\speed_controller_extension_chrome`. No Web Store, no
packaging needed.

---

## 1. Get the folder

Either use the project folder directly, or clone it:

```powershell
git clone https://github.com/azka226/genre-aware-video-speed.git D:\extensions\genre-aware-video-speed
```

> ⚠️ The browser loads the extension **from this folder every time it
> starts**. Don't delete, move or rename it afterwards — the extension would
> disappear (Chrome shows an error). Put it somewhere permanent.

Check: the folder you pick must contain `manifest.json` directly (not inside a
sub-folder).

---

## 2A. Google Chrome

1. Open a new tab and go to **`chrome://extensions`**
   (or menu ⋮ → **Extensions** → **Manage Extensions**).
2. Turn on **Developer mode** (switch in the top-right corner).
3. Click **Load unpacked** (top-left).
4. Select the extension folder (the one with `manifest.json`) → **Select Folder**.
5. The extension card appears: *Genre-Aware Video Speed 0.1.0*. Make sure its
   switch is **on**.
6. **Pin it** to the toolbar: click the puzzle-piece icon 🧩 next to the
   address bar → click the pin 📌 next to *Genre-Aware Video Speed*.

## 2B. Brave

Brave is built on Chromium, so it is the same steps with Brave's address:

1. Go to **`brave://extensions`**
   (or menu ☰ → **Extensions** → **Manage Extensions**).
2. Turn on **Developer mode** (top-right).
3. **Load unpacked** → select the folder → **Select Folder**.
4. Pin it: puzzle-piece icon 🧩 → pin 📌.

Notes for Brave:
- Brave Shields do not block this extension (it runs inside the page, it
  doesn't load ads/trackers).
- If you use Brave's **Private window**, extensions are off there by default:
  on the extension card → **Details** → turn on **Allow in Private**.

---

## 3. First use

- **Reload tabs that were already open** (F5). An extension is only injected
  into pages loaded *after* it was installed. The popup says "Not available on
  this page… reload the tab" when this is the case.
- Open a YouTube video → the speed overlay appears at the top-left of the
  video for a moment (e.g. `1× · Genre Music has no speed`).
- Click the toolbar icon to open the popup; **Settings** link at the bottom
  (or right-click the icon → **Options**).
- Suggested first setup in Settings: give speeds to the genres you watch
  (e.g. *Education* 1.75×, *Science & Technology* 1.5×, *Music* 1.0×) and set
  the *genre without a speed* default.

The extension does **not** run on browser pages (`chrome://…`, `brave://…`),
the Chrome Web Store, or the new-tab page. That's a browser rule.

---

## 4. Updating after you change the code (or `git pull`)

1. Save your changes / pull the new version into the **same folder**.
2. Go to `chrome://extensions` (or `brave://extensions`).
3. Click the **reload ↻** icon on the extension's card.
4. **Reload the open video tabs** (F5) — old tabs still run the old version.

Which changes need what:

| Changed file | What to do |
|---|---|
| `manifest.json`, `src/background.js` | Reload ↻ on the card |
| `src/content/*`, `src/lib/*` | Reload ↻ on the card **and** reload the web page |
| `src/popup/*`, `src/options/*` | Just close and reopen the popup / settings tab |

Your settings, genres and saved rules are **kept** when reloading or updating.
They are only lost if you **Remove** the extension — export a backup first
(Settings → *Export settings (JSON)*), then *Import* after reinstalling.

---

## 5. When something goes wrong

| Symptom | Fix |
|---|---|
| "Manifest file is missing or unreadable" | You selected the wrong folder — pick the one that directly contains `manifest.json`. |
| Red **Errors** button on the extension card | Click it to see the message and file/line. After fixing, click **Clear all** and reload ↻. |
| Nothing happens on a page | Reload the page (F5). Check the extension is on, not disabled for that site (popup), and the global switch in the popup is *On*. |
| Keys don't work | Click once on the page (not in the search box / comment field) and try again. Keys with Ctrl/Alt/Shift are not used. Check the key bindings in Settings. |
| Speed is not what you expect | Open the popup: it shows the speed **and the reason** (which rule won). |
| Extension gone after moving the folder | Remove the broken card, then **Load unpacked** again from the new location (settings are lost unless exported). |
| Chrome shows a warning about developer-mode extensions | Expected for unpacked extensions; keep it enabled. |

Debugging tools (for development):
- **Content scripts** (the part on YouTube / video pages): open the page →
  F12 → *Console*. Choose the extension's context in the dropdown at the top
  of the Console (default is *top*) to run code in it.
- **Popup**: right-click the toolbar icon → **Inspect popup**.
- **Background (service worker)**: on the extension card click
  **service worker** (Inspect views).
- **Settings page**: open it, press F12.

---

## 6. Removing it

`chrome://extensions` / `brave://extensions` → **Remove** on the card. This
deletes its stored settings too (export them first if you want to keep them).
The project folder itself is not touched.
