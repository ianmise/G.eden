# g.eden – website (step 1: front end)

Files:
- `index.html` – the whole site (open it in VS Code to read or edit the code)
- `images/` – the background photos (all free-licence Unsplash/Pexels)
- `.nojekyll` – tells GitHub to serve the files as they are

## Put it on GitHub and get a link
1. Make a free account at github.com.
2. Click **New repository**, name it `geden`, keep it **Public**, click **Create**.
3. Click **uploading an existing file**, drag in `index.html`, `.nojekyll`, `README.md` and the whole `images` folder, then **Commit changes**.
4. Open **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
5. After 1 to 2 minutes your link is `https://YOUR-USERNAME.github.io/geden/`
6. Admin screen: add `#admin` to the end of the link.

## Current status
Demo mode: sign up, log in, codes, profile and the M-Pesa prompt all run in the browser only.
Next step: connect Firebase (real accounts, emails, secure storage).
