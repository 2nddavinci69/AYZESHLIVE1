# AYZESHLIVE — Scan & Play AR

Image scan karein, video khud chal paye gi.

## Folder ka structure

```
index.html        (home page)
scan.html         (AR scan page)
style.css
app.js
targets.json      (kaun si image par kaun si video)
manifest.json
sw.js
.nojekyll
assets/
  logo.svg
  targets.mind    <-- aap ko banani hai
  ayatulkursi.mp4 <-- aap ki video
  jinpeng.mp4     <-- aap ki video
```

## Pehle ye 2 cheezein tayyar karein

1. **targets.mind**: scan wali images yahan compile karein
   https://hiukim.github.io/mind-ar-js-doc/tools/compile
   Images ko usi order mein daalein jis order mein `targets.json` mein hain
   (pehli image = targetIndex 0, doosri = 1). Download hui file ka naam `targets.mind` rakhein.
2. **Videos**: naam simple rakhein (spaces ya brackets na hon) aur `assets` folder mein rakhein.

## GitHub par upload (bina coding ke)

1. https://github.com par login karein, phir **New repository** dabayein.
   Naam likhein jaise `ayzeshlive`, **Public** chunein, **Create repository**.
2. **uploading an existing file** link dabayein.
3. Is folder ki **saari files** (aur `assets` folder) drag karke daalein, phir **Commit changes** dabayein.
   - GitHub website par ek file ki hadd 25 MB hai. Is se bari video ho to usay pehle chhota (compress) karein.
   - `.nojekyll` file zaroor upload karein (agar nazar na aaye to **Add file > Create new file** se `.nojekyll` naam ki khali file bana dein).
4. **Settings > Pages** mein jayein. **Source: Deploy from a branch**, branch **main**, folder **/ (root)**, phir **Save**.
5. 1 se 2 minute baad link milega:
   `https://AAPKA-USERNAME.github.io/ayzeshlive/`

GitHub Pages khud HTTPS deta hai, is liye camera chalta hai.

## Naya target add karna

1. Nayi image ko compiler mein dobara daal kar **sab images** ke sath nayi `targets.mind` banayein.
2. Nayi video `assets` mein rakhein.
3. `targets.json` mein nayi entry barhayein (targetIndex = image ka number).

## Masle ka hal

- **Camera nahi khulta**: browser mein camera Allow karein, aur link `https://` se shuru ho.
- **"File nahi mili"**: file ka naam aur `assets` folder check karein (chhote/bare harf bhi matter karte hain).
- **Video nahi chalti**: Start dabane ke baad hi chalti hai. Awaaz ke liye Unmute dabayein.
- **Purana page dikhe**: browser ka cache saaf karein ya page ko dobara load karein.
