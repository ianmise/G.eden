# g.eden (final)

Files: index.html (the whole site), images/, firestore.rules, .nojekyll

## Put it on GitHub
1. Open your repository. Delete the old `images` folder, `auth.js` and `index.html`.
2. Add file > Upload files. Drag in everything from this folder, including the `images` folder. Commit.
3. Wait 1 to 2 minutes, then open your site.

## Update the database rules (required: chat requests need them)
Firebase console > Firestore Database > Rules > delete all > paste firestore.rules > Publish.

## Admin
There is no separate admin login. Sign in with your admin email and password in the normal Log in form.
The site checks the `admins` collection for your UID (document with field active = true) and opens the admin dashboard.
