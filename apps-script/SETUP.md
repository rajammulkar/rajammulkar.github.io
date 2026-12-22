# Content and booking backend setup

The website never connects to Rajam's sheet. A small script that lives inside the sheet returns only public content. Rajam edits the sheet; the site updates within about 1 to 2 minutes. Only code changes need a redeploy.

The script can touch only this one sheet. It cannot read Drive or any other file, and Google's permission screen will say so.

## Part A: Rajam (about 10 minutes)

1. **The sheet** has these tabs, with these exact header rows (row 1):
   - `Site`: `Setting | Value`, one row per setting: headline, eyebrow, intro, banner_title, banner_subtitle, rajam_photo, podcast_text, podcast_url, youtube_url, instagram_url, kombucha_text, kombucha_url, fizzy_karma_logo, garfield_text, garfield_photo, garfield_instagram_url, contact_email, notification_email, whatsapp_number, whatsapp_group_url, whatsapp_community_url, show_products, practice_title, moments_title, podcast_title, fizzy_karma_title, garfield_title, connect_title, about_title, about_text, about_photo, testimonials_title, visit_title, visit_text, map_url, expect_text
   - `Practices`: `Title | Description | Order | Show | Photo` (Show: yes or no, where blank counts as yes and no, n, or false hides the row; Photo is optional, a Drive share link)
   - `Gallery`: `Photo | Caption | Order | Show` (Photo is a Drive share link; Caption is optional)
   - `Class_types`: `Title | Description | Photo | Order | Show` (the Classes page)
   - `Products`: `Product | Section | Size | Description | Price | Stock | Order | Show | Photo` (Stock is the number available right now; blank means sold out). For several bottle sizes, add one row per size with the same Product name and a Size such as `330 ml`. The site shows one card with a size dropdown, and each size has its own price and stock. `Size` can be left blank for a single-size product. `Section` is optional: rows with the same Section (for example `Kombucha` or `Wellness`) appear together under that heading, in the order the sections first appear in the tab. Rows with a blank Section appear without a heading.
   - `Orders`: `Timestamp | OrderRef | Product | Qty | Name | Email | Phone | Notes | Status` (leave empty)
   - `Classes`: `Class | Date | Time | Duration | Location | Spots | Price | Description | Type | Repeats | Until | Skip` (use real dates and times; Type, Repeats, Until, and Skip are optional. See "Weekly classes" below.)
   - `Bookings`: `Timestamp | ClassID | Class | Date | Time | Name | Email | Spots | Notes | Phone` (leave empty)
2. **Keep the sheet private.** Do not publish it to the web. Share it as an **Editor** with whoever will deploy the script (Part B).
3. **Photos.** Upload each photo to Drive, open its **Share** menu, set general access to "Anyone with the link can view", and copy the link. Paste that link into `rajam_photo`, `garfield_photo`, `fizzy_karma_logo`, the `Photo` column of `Practices`, or the `Photo` column of `Gallery`. The script never reads Drive; it only builds a picture link from the file ID in the link.
4. **`whatsapp_number`** is Rajam's WhatsApp number with the country code and digits only, for example `14155551234`. After a product order, customers see a button that opens WhatsApp with their order typed in. Leave it blank to hide the button.
5. **`whatsapp_group_url`** and **`whatsapp_community_url`** are WhatsApp invite links (they start with `https://chat.whatsapp.com/`). They appear as the "Join WhatsApp Group" and "Sound Medicine WhatsApp Community" buttons in the Connect section. A blank row hides its button. Only WhatsApp links are accepted.
6. **`show_products`** turns the Products page on or off. Set it to `no` to hide the Products menu link, the Shop products button, and ordering (the page then says products are not available). Blank or `yes` shows them.
7. **`notification_email`** is where booking emails go. If it is blank, bookings are still saved to the `Bookings` tab, but no email is sent.

## Part B: whoever deploys (one time)

1. Open Rajam's sheet. Choose **Extensions > Apps Script**. The script must be created from inside the sheet this way.
2. Delete the starter code and paste in `apps-script/Code.gs`.
3. Click the gear icon (**Project Settings**), turn on **Show "appsscript.json" manifest file in editor**, go back to the editor, open `appsscript.json`, and replace its contents with `apps-script/appsscript.json`. This limits the script to this one sheet and sending email.
4. Click **Deploy > New deployment > Web app**. Set **Execute as: Me** and **Who has access: Anyone**. Deploy.
5. Check the permission screen. It must list only: "See, edit, create, and delete your spreadsheets in Google Drive" limited to this sheet, and "Send email as you". If it asks for all of your Drive files, stop and re-check step 3.
6. Copy the **Web app URL** (it ends in `/exec`) and paste it into `API_URL` in `config.js`. Push the site.

"Anyone" lets the website call the script. It does not open the sheet. Visitors can see only what the script returns: public text, links, photo links, class types, upcoming classes, and spots left. The notification email and the `Bookings` tab are never returned.

## About, testimonials, and visit details (main page and About page)

These appear only when filled in, so nothing shows empty.

- **About page:** `about_text` in the `Site` tab (a few paragraphs about Rajam, her training and years teaching) fills the separate About page. The picture beside it is `about_photo` (a Drive share link); if that is blank, it uses `rajam_photo`. `about_title` changes the heading (default "About Rajam"). The "About" menu link appears on every page only when `about_text` is filled in.
- **Where and what to expect:** `visit_text` (address, parking, online or in person), `map_url` (an `https://` Google Maps link, shows an "Open in Maps" button), and `expect_text` (what to bring, what a class is like). `visit_title` changes the heading.
- **Testimonials:** a `Testimonials` tab with headers `Quote | Name | Section | Order | Show`. One row per quote. `Section` decides where it appears: leave it blank or write `Yoga` for the main page, or write the name of a section from the `Products` tab (for example `Kombucha`; a partial name works, so `Kombucha` also matches a section called `Fizzy Karma - Kombucha`) to show it on the products page under that section. Up to 12 show on the main page and 6 under each product section. `testimonials_title` changes the heading (default "Kind Words"). Get each person's permission before posting their words and name.
- Press Enter inside a cell (Cmd+Enter in Google Sheets) for a new line. The site keeps your line breaks.

## Classes page

The `Class_types` tab fills the Classes page (the "Classes" link in the menu). Row 1 headers: `Title | Description | Photo | Order | Show`. One row per kind of class Rajam teaches.

- **Title** is the class name, such as Iyengar Yoga. **Description** can be several paragraphs (press Enter inside the cell for a new line, Cmd+Enter in Google Sheets).
- **Photo** is a Drive share link ("Anyone with the link can view"), or leave it blank for a text only row. Rows alternate with the picture on the left and right.
- **Order** sorts rows (lowest first). **Show** set to `no` hides a row.
- If there is no `Class_types` tab, the page uses the `Practices` tab, then the built in text. This tab is separate from `Practices`, which feeds the cards on the main page.

## Special events

The **Events** tab feeds the "Special Events" section above the weekly classes. Row 1 headers: `Title | Date | End Date | Time | Location | Price | Description | Photo | Link | Show`. One row per event.

- **Title** and **Date** (year-month-day, such as `2027-02-14`) are required. **End Date** is for multi-day events.
- **Time** is free text, such as `7:00 PM` or `9 AM to 5 PM`. For several times or time zones, put each on its own line in the cell (Cmd+Enter in Google Sheets, or separate them with `;`), for example `4 pm - 6 pm PST` then `7 pm - 9 pm EST`. Each shows on its own line. **Price** is free text, such as `$30`.
- **Photo** is a Drive share link ("Anyone with the link can view"), or any `https://` link straight to a picture. **Link** is an optional `https://` page; it shows a "Learn more" button.
- **Show** set to `no` hides a row. Past events disappear on their own. If nothing is upcoming, the section is hidden. The site shows up to 12 events, soonest first.

## Class passes (private tracker, Rajam approves each email)

The `Passes` tab tracks each customer's pass. It is never shown on the website.

Row 1 headers: `Name | Email | Start Date | Classes | Send Renewal | Used | Left | Weeks Under 2 | Expires | Status | Renewal Sent`

- **Rajam fills in** `Name`, `Email` (the same email the customer books with), `Start Date` (such as `2027-01-04`), and `Classes` (blank means 8). One row per pass. Make the `Send Renewal` column checkboxes (select it, then Insert > Checkbox).
- A pass **expires 30 days after the start date**. A pass starting January 4, 2027 expires February 3, 2027. Using up the classes early does not end the pass.
- **The sheet fills in** `Used` (classes booked between the start date and the expiry, counted from the `Bookings` tab by email), `Left`, `Weeks Under 2` (finished 7 day blocks, out of the first four, with fewer than 2 classes), `Expires`, `Status` (green `Active`, yellow `Ending soon` with 3 days or less left, red `Expired`), and `Renewal Sent` (the date).
- **Rajam approves every email.** She ticks `Send Renewal` on the customers she wants to email, then chooses **Passes > Email ticked renewals** in the sheet menu (reload the sheet once to see the menu). She sees the list and must click Yes. Only passes that are `Ending soon` or `Expired` are emailed. `Renewal Sent` records the date and the tick clears. Nothing is ever sent automatically.
- **Emails come from the Google account of the person who clicks the menu item**, so Rajam should do it while signed in to her own account. The first time, Google asks her to allow sending email.
- For a renewal, add a new row with the new start date.
- Used counts classes booked, not classes attended. Emails only go to addresses typed in the `Passes` tab.

## Weekly classes

A class that meets every week needs one row, not one per week.

- **Date** is the first session. **Repeats** is `weekly`. **Until** is the last date it can happen. Each week appears as its own class with its own spots and bookings.
- **Skip** is optional. List dates to cancel, as `2027-01-21, 2027-01-28` (year-month-day, separated by commas).
- If **Until** is blank, the class repeats for 12 weeks after the first date. The site never lists classes more than 26 weeks ahead.
- If a date, time, or class name changes after people have booked a week, those earlier bookings no longer match it. Email those people instead.

## Good to know

- Edits to the sheet appear on the site within about 1 to 2 minutes (the script and each browser tab keep a copy for 1 minute).
- A link in the sheet must start with `https://` or it is ignored. A link that is blank stays hidden on the site.
- After changing `Code.gs`, choose **Deploy > Manage deployments > Edit > New version**. The URL stays the same.
- Visitors do not get a confirmation email. That would let strangers use the form to send email to any address.
