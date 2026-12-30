# Hindi and Tamil to check

Claude drafted these and no speaker has read them yet. Please check that each says what the English says, sounds natural, and
fits a kitchen app. Words in {braces} are filled in by the app (a food, a date, a number): keep them exactly as they are.
Fix a line in `src/i18n.py`, then run `python scripts/export_i18n.py`.

## New (24)

| Key | English | Hindi | Tamil | OK? |
|---|---|---|---|---|
| `own_title` | Your own items | आपकी जोड़ी हुई चीज़ें | நீங்கள் சேர்த்தவை | |
| `own_add` | Add something else | कुछ और जोड़ें | வேறு ஏதாவது சேர்க்கவும் | |
| `own_add_button` | Add | जोड़ें | சேர் | |
| `own_remove` | Remove {food} | {food} हटाएँ | {food} நீக்கு | |
| `own_on_list` | {food} is already on your list. | {food} पहले से आपकी सूची में है। | {food} ஏற்கனவே உங்கள் பட்டியலில் உள்ளது. | |
| `own_full` | You have {n} items of your own, the most a list can hold. Remove one first. | आपकी जोड़ी हुई {n} चीज़ें हो गई हैं, सूची में इससे ज़्यादा नहीं आ सकतीं। पहले कोई एक हटाएँ। | நீங்கள் {n} பொருட்களைச் சேர்த்துவிட்டீர்கள்; இதற்கு மேல் சேர்க்க முடியாது. முதலில் ஒன்றை நீக்கவும். | |
| `own_note` | These stay until you remove them, on every device you sign in on. | हटाने तक ये बनी रहेंगी, हर उस डिवाइस पर जहाँ आप साइन इन करें। | நீங்கள் நீக்கும் வரை, உள்நுழையும் எல்லாச் சாதனங்களிலும் இவை இருக்கும். | |
| `foods_tab` | Foods | चीज़ें | பொருட்கள் | |
| `foods_note` | Fix a name, type or shelf life that is wrong. A new name shows on everything you have logged for that food. | नाम, किस्म या कितने दिन ठीक रहती है, गलत हो तो यहाँ ठीक करें। नया नाम उस चीज़ की हर पुरानी एंट्री पर भी दिखेगा। | பெயர், வகை அல்லது எத்தனை நாள் நன்றாக இருக்கும் என்பது தவறாக இருந்தால் இங்கே திருத்தவும். புதிய பெயர் அந்தப் பொருளின் எல்லாப் பதிவுகளிலும் தோன்றும். | |
| `food_name` | Name | नाम | பெயர் | |
| `food_days` | Stays good {n} days | {n} दिन ठीक रहती है | {n} நாட்கள் நன்றாக இருக்கும் | |
| `food_days_one` | Stays good 1 day | 1 दिन ठीक रहती है | 1 நாள் நன்றாக இருக்கும் | |
| `food_days_unknown` | Shelf life not set | कितने दिन ठीक रहती है, यह नहीं लिखा | எத்தனை நாள் நன்றாக இருக்கும் என்று குறிப்பிடவில்லை | |
| `food_days_range` | Days must be a whole number from 0 to {max}. | दिन 0 से {max} तक की पूरी संख्या होनी चाहिए। | நாட்கள் 0 முதல் {max} வரை முழு எண்ணாக இருக்க வேண்டும். | |
| `change_food_label` | Change {food} | {food} बदलें | {food} மாற்று | |
| `name_taken` | You already have a food called {food}. Choose another name. | {food} नाम की चीज़ पहले से है। कोई और नाम चुनें। | {food} என்ற பெயரில் ஏற்கனவே ஒரு பொருள் உள்ளது. வேறு பெயரைத் தேர்ந்தெடுக்கவும். | |
| `too_old` | Choose a date from the year 2000 or later. | सन 2000 या उसके बाद की तारीख चुनें। | 2000-ஆம் ஆண்டு அல்லது அதற்குப் பிந்தைய தேதியைத் தேர்ந்தெடுக்கவும். | |
| `bill_day` | Date on the bill | बिल की तारीख | பில்லில் உள்ள தேதி | |
| `bill_day_read` | Read from the bill. Check it before you save. | बिल से पढ़ी गई। सेव करने से पहले जाँच लें। | பில்லிலிருந்து படிக்கப்பட்டது. சேமிக்கும் முன் சரிபார்க்கவும். | |
| `bill_day_today` | No clear date was found on the bill, so this is today. Change it if you shopped on another day. | बिल पर साफ़ तारीख नहीं मिली, इसलिए आज की तारीख है। किसी और दिन खरीदा हो तो बदल दें। | பில்லில் தெளிவான தேதி கிடைக்கவில்லை, எனவே இன்றைய தேதி உள்ளது. வேறு நாளில் வாங்கியிருந்தால் மாற்றவும். | |
| `bill_day_missing` | Choose the day you shopped. | जिस दिन खरीदा, वह तारीख चुनें। | வாங்கிய நாளைத் தேர்ந்தெடுக்கவும். | |
| `bill_day_old` | {date} is {days} days ago. | {date} को {days} दिन हो चुके हैं। | {date} முடிந்து {days} நாட்கள் ஆகின்றன. | |
| `bill_day_old_yes` | Yes, that date is right | हाँ, यह तारीख सही है | ஆம், அந்தத் தேதி சரி | |
| `bill_day_confirm` | Confirm the old date or change it, then save. | पुरानी तारीख की पुष्टि करें या उसे बदलें, फिर सेव करें। | பழைய தேதியை உறுதிசெய்யவும் அல்லது மாற்றவும், பிறகு சேமிக்கவும். | |

## Changed (1)

| Key | English | Hindi | Tamil | OK? |
|---|---|---|---|---|
| `reset_what` | This deletes, for good, every purchase, pantry check and food you have logged, and the items you added to your shopping list. You stay signed in, and your settings stay. | इससे आपकी लिखी हर खरीदारी, रसोई जाँच और चीज़, और खरीदारी सूची में आपकी जोड़ी हुई चीज़ें, हमेशा के लिए मिट जाएँगी। आप साइन इन रहेंगे और आपकी सेटिंग्स बनी रहेंगी। | நீங்கள் பதிவு செய்த எல்லா வாங்குதல்களும் சரிபார்ப்புகளும் பொருட்களும், வாங்கும் பட்டியலில் நீங்கள் சேர்த்தவையும் நிரந்தரமாக நீக்கப்படும். நீங்கள் உள்நுழைந்தே இருப்பீர்கள்; உங்கள் அமைப்புகளும் அப்படியே இருக்கும். | |
