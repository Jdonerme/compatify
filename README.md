Compatify
=========

![Screenshot](/home.jpg "Home Screen")

*Test your music compatibility with your friends and significant others!*

Live Website: https://compatify.herokuapp.com/

Inspiration
-----------

Music is a window to the soul. We wanted to peek into the hearts of our friends
to test their musical compatibilities with us.

Description
-----------

Compatify was originally built over 12 hours at the 5C Hackathon (Spring 2016)
at Pomona College. It compares two Spotify users' saved libraries and selected
playlists, matches songs across deluxe albums, remasters, and featured artist
credits, counts each unique song once for compatibility scoring and rankings
while keeping all shared versions ready for export, surfaces exclusive-track
recommendations, and builds a shared Spotify playlist.

Tech Stack
----------

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, custom responsive SVG gauge
- **Backend:** Node.js 22, TypeScript, Express, Spotify Web API

Roles
-----

Frontend & Design: Catherine Ma, Celia Zhang

Backend & Spotify API: Joon Hee Lee

Logic & Algorithms: Joseph Donermeyer

Local Use
---------

1. Copy `.env.example` and configure `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`.
2. Install dependencies:
   `npm install`
3. Run unit tests:
   `npm test`
4. Start the development server on port 3000:
   `npm run dev`

Deploying to Heroku (`compatify.herokuapp.com`)
-----------------------------------------------

This repository includes `Procfile`, `engines.node` (`22.x`), and `heroku-postbuild`.
When deploying to the existing Heroku app (which previously used Python), run these
one-time steps:

1. Switch the buildpack to Node.js:
   `heroku buildpacks:set heroku/nodejs -a compatify`
2. Set your Heroku Config Vars:
   - `SPOTIFY_CLIENT_ID`
   - `SPOTIFY_CLIENT_SECRET`
   - `APP_URL=https://compatify.herokuapp.com`
3. Add `https://compatify.herokuapp.com/auth/callback` to your Redirect URIs in
   the Spotify Developer Dashboard.
4. Deploy:
   `git push heroku main`
