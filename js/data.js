/*
 * Curriculum: Zero -> Hero.
 * Each unit: id, title (Hebrew), icon, kind ('letters' | 'words' | 'sentences'), tip (short Hebrew grammar note), items.
 * Each item: en (English), he (Hebrew meaning), say (how it sounds, in Hebrew letters — optional, used for early units).
 */
(function (root) {
  const UNITS = [
    {
      id: 'abc1', title: 'האלף-בית האנגלי (A–M)', icon: '🔤', kind: 'letters',
      tip: 'באנגלית כותבים משמאל לימין. לכל אות יש שם (איך קוראים לה) וצליל (איך היא נשמעת במילה).',
      items: [
        { en: 'A', he: 'אֵיי — כמו ב-apple (תפוח)', say: 'אֵיי' },
        { en: 'B', he: 'בִּי — כמו ב-ball (כדור)', say: 'בִּי' },
        { en: 'C', he: 'סִי — כמו ב-cat (חתול)', say: 'סִי' },
        { en: 'D', he: 'דִּי — כמו ב-dog (כלב)', say: 'דִּי' },
        { en: 'E', he: 'אִי — כמו ב-egg (ביצה)', say: 'אִי' },
        { en: 'F', he: 'אֶף — כמו ב-fish (דג)', say: 'אֶף' },
        { en: 'G', he: 'גִ׳י — כמו ב-girl (ילדה)', say: 'גִ׳י' },
        { en: 'H', he: 'אֵייץ׳ — כמו ב-house (בית)', say: 'אֵייץ׳' },
        { en: 'I', he: 'אַיי — כמו ב-ice (קרח)', say: 'אַיי' },
        { en: 'J', he: 'גֵ׳יי — כמו ב-juice (מיץ)', say: 'גֵ׳יי' },
        { en: 'K', he: 'קֵיי — כמו ב-king (מלך)', say: 'קֵיי' },
        { en: 'L', he: 'אֶל — כמו ב-lion (אריה)', say: 'אֶל' },
        { en: 'M', he: 'אֶם — כמו ב-moon (ירח)', say: 'אֶם' }
      ]
    },
    {
      id: 'abc2', title: 'האלף-בית האנגלי (N–Z)', icon: '🔡', kind: 'letters',
      tip: 'יש 26 אותיות באנגלית. האותיות A, E, I, O, U הן תנועות (vowels) — הן נותנות את הצליל "א/אה/אי/או/או".',
      items: [
        { en: 'N', he: 'אֶן — כמו ב-nose (אף)', say: 'אֶן' },
        { en: 'O', he: 'אוֹ — כמו ב-orange (תפוז)', say: 'אוֹ' },
        { en: 'P', he: 'פִּי — כמו ב-pen (עט)', say: 'פִּי' },
        { en: 'Q', he: 'קְיוּ — כמו ב-queen (מלכה)', say: 'קְיוּ' },
        { en: 'R', he: 'אָר — כמו ב-rain (גשם)', say: 'אָר' },
        { en: 'S', he: 'אֶס — כמו ב-sun (שמש)', say: 'אֶס' },
        { en: 'T', he: 'טִי — כמו ב-tree (עץ)', say: 'טִי' },
        { en: 'U', he: 'יוּ — כמו ב-umbrella (מטרייה)', say: 'יוּ' },
        { en: 'V', he: 'וִי — כמו ב-van (טנדר)', say: 'וִי' },
        { en: 'W', he: 'דַאבְּלְיוּ — כמו ב-water (מים)', say: 'דַאבְּלְיוּ' },
        { en: 'X', he: 'אֶקְס — כמו ב-box (קופסה)', say: 'אֶקְס' },
        { en: 'Y', he: 'וַוי — כמו ב-yes (כן)', say: 'וַוי' },
        { en: 'Z', he: 'זִי / זֶד — כמו ב-zoo (גן חיות)', say: 'זִי' }
      ]
    },
    {
      id: 'greet', title: 'ברכות ונימוסים', icon: '👋', kind: 'words',
      tip: 'Hello = שלום (בפגישה), Goodbye = שלום (בפרידה). Please ו-Thank you הן המילים הכי חשובות באנגלית!',
      items: [
        { en: 'hello', he: 'שלום', say: 'הֶלוֹ' },
        { en: 'hi', he: 'היי', say: 'הַיי' },
        { en: 'goodbye', he: 'להתראות', say: 'גוּד-בַּיי' },
        { en: 'please', he: 'בבקשה', say: 'פְּלִיז' },
        { en: 'thank you', he: 'תודה', say: 'תֶ׳נְק יוּ' },
        { en: 'yes', he: 'כן', say: 'יֶס' },
        { en: 'no', he: 'לא', say: 'נוֹ' },
        { en: 'sorry', he: 'סליחה (התנצלות)', say: 'סוֹרִי' },
        { en: 'excuse me', he: 'סליחה (פנייה)', say: 'אֶקְסְקְיוּז מִי' },
        { en: 'good morning', he: 'בוקר טוב', say: 'גוּד מוֹרְנִינְג' },
        { en: 'good night', he: 'לילה טוב', say: 'גוּד נַייט' },
        { en: 'welcome', he: 'ברוך הבא', say: 'וֶלְקַם' }
      ]
    },
    {
      id: 'numbers', title: 'מספרים', icon: '🔢', kind: 'words',
      tip: 'המספרים 13–19 נגמרים ב-teen (טִין): thirteen, fourteen... העשרות נגמרות ב-ty: twenty, thirty.',
      items: [
        { en: 'one', he: 'אחת (1)', say: 'וַואן' },
        { en: 'two', he: 'שתיים (2)', say: 'טוּ' },
        { en: 'three', he: 'שלוש (3)', say: 'תְ׳רִי' },
        { en: 'four', he: 'ארבע (4)', say: 'פוֹר' },
        { en: 'five', he: 'חמש (5)', say: 'פַייב' },
        { en: 'six', he: 'שש (6)', say: 'סִיקְס' },
        { en: 'seven', he: 'שבע (7)', say: 'סֶבֶן' },
        { en: 'eight', he: 'שמונה (8)', say: 'אֵייט' },
        { en: 'nine', he: 'תשע (9)', say: 'נַיין' },
        { en: 'ten', he: 'עשר (10)', say: 'טֶן' },
        { en: 'twenty', he: 'עשרים (20)', say: 'טְוֶונְטִי' },
        { en: 'hundred', he: 'מאה (100)', say: 'הַאנְדְרֶד' }
      ]
    },
    {
      id: 'colors', title: 'צבעים', icon: '🎨', kind: 'words',
      tip: 'באנגלית שם התואר בא לפני שם העצם: a red car = מכונית אדומה.',
      items: [
        { en: 'red', he: 'אדום', say: 'רֶד' },
        { en: 'blue', he: 'כחול', say: 'בְּלוּ' },
        { en: 'green', he: 'ירוק', say: 'גְרִין' },
        { en: 'yellow', he: 'צהוב', say: 'יֶלוֹ' },
        { en: 'black', he: 'שחור', say: 'בְּלֶק' },
        { en: 'white', he: 'לבן', say: 'וַוייט' },
        { en: 'orange', he: 'כתום', say: 'אוֹרֶנְג׳' },
        { en: 'pink', he: 'ורוד', say: 'פִּינְק' },
        { en: 'purple', he: 'סגול', say: 'פֶּרְפֶּל' },
        { en: 'brown', he: 'חום', say: 'בְּרַאוּן' },
        { en: 'gray', he: 'אפור', say: 'גְרֵיי' }
      ]
    },
    {
      id: 'family', title: 'משפחה ואנשים', icon: '👨‍👩‍👧', kind: 'words',
      tip: 'בשביל "שלי" אומרים my לפני המילה: my mother = אמא שלי.',
      items: [
        { en: 'mother', he: 'אמא', say: 'מַאדֶ׳ר' },
        { en: 'father', he: 'אבא', say: 'פָאדֶ׳ר' },
        { en: 'brother', he: 'אח', say: 'בְּרַאדֶ׳ר' },
        { en: 'sister', he: 'אחות', say: 'סִיסְטֶר' },
        { en: 'baby', he: 'תינוק', say: 'בֵּייבִּי' },
        { en: 'friend', he: 'חבר', say: 'פְרֶנְד' },
        { en: 'man', he: 'גבר', say: 'מֶן' },
        { en: 'woman', he: 'אישה', say: 'וּוּמֶן' },
        { en: 'boy', he: 'ילד', say: 'בּוֹי' },
        { en: 'girl', he: 'ילדה', say: 'גֶרְל' },
        { en: 'family', he: 'משפחה', say: 'פֶמִילִי' },
        { en: 'children', he: 'ילדים', say: 'צִ׳ילְדְרֶן' }
      ]
    },
    {
      id: 'food', title: 'אוכל ושתייה', icon: '🍎', kind: 'words',
      tip: 'לפני מילה שמתחילה בתנועה משתמשים ב-an: an apple, an egg. אחרת a: a banana.',
      items: [
        { en: 'water', he: 'מים', say: 'ווֹטֶר' },
        { en: 'bread', he: 'לחם', say: 'בְּרֶד' },
        { en: 'apple', he: 'תפוח', say: 'אֶפֶּל' },
        { en: 'milk', he: 'חלב', say: 'מִילְק' },
        { en: 'coffee', he: 'קפה', say: 'קוֹפִי' },
        { en: 'tea', he: 'תה', say: 'טִי' },
        { en: 'egg', he: 'ביצה', say: 'אֶג' },
        { en: 'cheese', he: 'גבינה', say: 'צִ׳יז' },
        { en: 'chicken', he: 'עוף', say: 'צִ׳יקֶן' },
        { en: 'rice', he: 'אורז', say: 'רַייס' },
        { en: 'juice', he: 'מיץ', say: 'גִ׳וּס' },
        { en: 'breakfast', he: 'ארוחת בוקר', say: 'בְּרֶקְפַסְט' }
      ]
    },
    {
      id: 'animals', title: 'חיות', icon: '🐶', kind: 'words',
      tip: 'רבים באנגלית: מוסיפים s בסוף. a cat → two cats. יש יוצאי דופן: mouse → mice.',
      items: [
        { en: 'dog', he: 'כלב', say: 'דוֹג' },
        { en: 'cat', he: 'חתול', say: 'קֶט' },
        { en: 'bird', he: 'ציפור', say: 'בֶּרְד' },
        { en: 'fish', he: 'דג', say: 'פִישׁ' },
        { en: 'horse', he: 'סוס', say: 'הוֹרְס' },
        { en: 'cow', he: 'פרה', say: 'קַאוּ' },
        { en: 'lion', he: 'אריה', say: 'לַאיֶן' },
        { en: 'monkey', he: 'קוף', say: 'מַאנְקִי' },
        { en: 'elephant', he: 'פיל', say: 'אֶלֶפֶנְט' },
        { en: 'mouse', he: 'עכבר', say: 'מַאוּס' },
        { en: 'snake', he: 'נחש', say: 'סְנֵייק' }
      ]
    },
    {
      id: 'home', title: 'בבית ובעיר', icon: '🏠', kind: 'words',
      tip: 'the = ה׳ הידיעה. the house = הבית. a house = בית (כלשהו).',
      items: [
        { en: 'house', he: 'בית', say: 'הַאוּס' },
        { en: 'door', he: 'דלת', say: 'דוֹר' },
        { en: 'window', he: 'חלון', say: 'וִינְדוֹ' },
        { en: 'table', he: 'שולחן', say: 'טֵייבֶּל' },
        { en: 'chair', he: 'כיסא', say: 'צֶ׳ר' },
        { en: 'bed', he: 'מיטה', say: 'בֶּד' },
        { en: 'car', he: 'מכונית', say: 'קַאר' },
        { en: 'street', he: 'רחוב', say: 'סְטְרִיט' },
        { en: 'school', he: 'בית ספר', say: 'סְקוּל' },
        { en: 'shop', he: 'חנות', say: 'שׁוֹפּ' },
        { en: 'city', he: 'עיר', say: 'סִיטִי' },
        { en: 'book', he: 'ספר', say: 'בּוּק' }
      ]
    },
    {
      id: 'verbs', title: 'פעלים בסיסיים', icon: '🏃', kind: 'words',
      tip: 'פועל בסיסי באנגלית בא עם to: to eat = לאכול. אחרי I/you/we/they משתמשים בו כמו שהוא: I eat.',
      items: [
        { en: 'eat', he: 'לאכול', say: 'אִיט' },
        { en: 'drink', he: 'לשתות', say: 'דְרִינְק' },
        { en: 'go', he: 'ללכת / לנסוע', say: 'גוֹ' },
        { en: 'come', he: 'לבוא', say: 'קַאם' },
        { en: 'see', he: 'לראות', say: 'סִי' },
        { en: 'want', he: 'לרצות', say: 'ווֹנְט' },
        { en: 'like', he: 'לאהוב / לחבב', say: 'לַייק' },
        { en: 'have', he: 'שיש לי / להחזיק', say: 'הֶב' },
        { en: 'speak', he: 'לדבר', say: 'סְפִּיק' },
        { en: 'read', he: 'לקרוא', say: 'רִיד' },
        { en: 'write', he: 'לכתוב', say: 'רַייט' },
        { en: 'sleep', he: 'לישון', say: 'סְלִיפּ' },
        { en: 'work', he: 'לעבוד', say: 'וֶורְק' },
        { en: 'learn', he: 'ללמוד', say: 'לֶרְן' }
      ]
    },
    {
      id: 'tobe', title: 'אני, אתה, הוא — הפועל to be', icon: '🧍', kind: 'sentences',
      tip: 'בעברית אומרים "אני שמח". באנגלית חייבים פועל: I am happy. I → am, he/she/it → is, you/we/they → are.',
      items: [
        { en: 'I am happy', he: 'אני שמח', say: 'אַיי אֶם הֶפִּי' },
        { en: 'You are my friend', he: 'אתה החבר שלי', say: 'יוּ אָר מַיי פְרֶנְד' },
        { en: 'He is tall', he: 'הוא גבוה', say: 'הִי אִיז טוֹל' },
        { en: 'She is a teacher', he: 'היא מורה', say: 'שִׁי אִיז אֶ טִיצֶ׳ר' },
        { en: 'It is cold', he: 'קר (זה קר)', say: 'אִיט אִיז קוֹלְד' },
        { en: 'We are a family', he: 'אנחנו משפחה', say: 'וִוי אָר אֶ פֶמִילִי' },
        { en: 'They are students', he: 'הם סטודנטים', say: 'דֶ׳יי אָר סְטוּדֶנְטְס' },
        { en: 'I am not tired', he: 'אני לא עייף', say: 'אַיי אֶם נוֹט טַיירְד' },
        { en: 'The dog is big', he: 'הכלב גדול', say: 'דֶ׳ה דוֹג אִיז בִּיג' },
        { en: 'My name is Dan', he: 'השם שלי הוא דן', say: 'מַיי נֵיים אִיז דֶן' }
      ]
    },
    {
      id: 'present', title: 'משפטים בהווה', icon: '💬', kind: 'sentences',
      tip: 'בהווה פשוט, אחרי he/she/it מוסיפים s לפועל: I like → she likes. שלילה: I do not (don\'t) like.',
      items: [
        { en: 'I like apples', he: 'אני אוהב תפוחים' },
        { en: 'She has a cat', he: 'יש לה חתול' },
        { en: 'We drink water', he: 'אנחנו שותים מים' },
        { en: 'He works in a shop', he: 'הוא עובד בחנות' },
        { en: 'They live in a big house', he: 'הם גרים בבית גדול' },
        { en: 'I speak English', he: 'אני מדבר אנגלית' },
        { en: 'I do not eat meat', he: 'אני לא אוכל בשר' },
        { en: 'My sister reads books', he: 'אחותי קוראת ספרים' },
        { en: 'I want a cup of coffee', he: 'אני רוצה כוס קפה' },
        { en: 'The children go to school', he: 'הילדים הולכים לבית הספר' }
      ]
    },
    {
      id: 'questions', title: 'שאלות', icon: '❓', kind: 'sentences',
      tip: 'מילות שאלה: What = מה, Where = איפה, Who = מי, When = מתי, Why = למה, How = איך.',
      items: [
        { en: 'What is your name?', he: 'מה השם שלך?' },
        { en: 'How are you?', he: 'מה שלומך?' },
        { en: 'Where are you from?', he: 'מאיפה אתה?' },
        { en: 'How old are you?', he: 'בן כמה אתה?' },
        { en: 'Where is the bathroom?', he: 'איפה השירותים?' },
        { en: 'What time is it?', he: 'מה השעה?' },
        { en: 'Do you speak English?', he: 'אתה מדבר אנגלית?' },
        { en: 'How much is it?', he: 'כמה זה עולה?' },
        { en: 'Can you help me?', he: 'אתה יכול לעזור לי?' },
        { en: 'Why are you sad?', he: 'למה אתה עצוב?' }
      ]
    },
    {
      id: 'now', title: 'מה קורה עכשיו (ing)', icon: '⏳', kind: 'sentences',
      tip: 'כדי לומר שמשהו קורה ממש עכשיו: am/is/are + פועל + ing. I am eating = אני אוכל (עכשיו).',
      items: [
        { en: 'I am reading a book', he: 'אני קורא ספר (עכשיו)' },
        { en: 'She is cooking dinner', he: 'היא מבשלת ארוחת ערב' },
        { en: 'They are playing football', he: 'הם משחקים כדורגל' },
        { en: 'It is raining', he: 'יורד גשם' },
        { en: 'We are watching a movie', he: 'אנחנו צופים בסרט' },
        { en: 'He is sleeping now', he: 'הוא ישן עכשיו' },
        { en: 'Are you listening to me?', he: 'אתה מקשיב לי?' },
        { en: 'I am learning English', he: 'אני לומד אנגלית' },
        { en: 'The baby is crying', he: 'התינוק בוכה' },
        { en: 'What are you doing?', he: 'מה אתה עושה?' }
      ]
    },
    {
      id: 'past', title: 'עבר', icon: '📜', kind: 'sentences',
      tip: 'בעבר פשוט מוסיפים ed: work → worked. יש פעלים חריגים: go → went, eat → ate, see → saw, have → had.',
      items: [
        { en: 'I went to the beach', he: 'הלכתי לים' },
        { en: 'She ate a sandwich', he: 'היא אכלה כריך' },
        { en: 'We saw a good movie', he: 'ראינו סרט טוב' },
        { en: 'He worked all day', he: 'הוא עבד כל היום' },
        { en: 'They visited their family', he: 'הם ביקרו את המשפחה שלהם' },
        { en: 'I was tired yesterday', he: 'הייתי עייף אתמול' },
        { en: 'We were at home', he: 'היינו בבית' },
        { en: 'I did not sleep well', he: 'לא ישנתי טוב' },
        { en: 'Did you call me?', he: 'התקשרת אליי?' },
        { en: 'I had a great time', he: 'היה לי כיף גדול' }
      ]
    },
    {
      id: 'future', title: 'עתיד ותוכניות', icon: '🚀', kind: 'sentences',
      tip: 'עתיד: will + פועל (I will help). לתוכניות: am/is/are going to + פועל (I am going to travel).',
      items: [
        { en: 'I will call you tomorrow', he: 'אתקשר אליך מחר' },
        { en: 'It will be hot today', he: 'יהיה חם היום' },
        { en: 'We are going to travel to London', he: 'אנחנו הולכים לטוס ללונדון' },
        { en: 'She will help you', he: 'היא תעזור לך' },
        { en: 'I am going to study tonight', he: 'אני הולך ללמוד הלילה' },
        { en: 'Will you come to the party?', he: 'תבוא למסיבה?' },
        { en: 'I will not be late', he: 'לא אאחר' },
        { en: 'They are going to buy a car', he: 'הם הולכים לקנות מכונית' },
        { en: 'See you next week', he: 'נתראה בשבוע הבא' },
        { en: 'I hope it will be fun', he: 'אני מקווה שיהיה כיף' }
      ]
    },
    {
      id: 'travel', title: 'בחו״ל — שדה תעופה ומסעדה', icon: '✈️', kind: 'sentences',
      tip: 'כדי לבקש בנימוס אומרים I would like (I\'d like) במקום I want. זה נשמע הרבה יותר מנומס.',
      items: [
        { en: 'I would like a table for two', he: 'אשמח לשולחן לשניים' },
        { en: 'Can I see the menu please?', he: 'אפשר לראות את התפריט בבקשה?' },
        { en: 'The check please', he: 'את החשבון בבקשה' },
        { en: 'Where is my gate?', he: 'איפה השער שלי?' },
        { en: 'Here is my passport', he: 'הנה הדרכון שלי' },
        { en: 'I have a reservation', he: 'יש לי הזמנה' },
        { en: 'How do I get to the train station?', he: 'איך מגיעים לתחנת הרכבת?' },
        { en: 'Is breakfast included?', he: 'ארוחת הבוקר כלולה?' },
        { en: 'I am allergic to nuts', he: 'אני אלרגי לאגוזים' },
        { en: 'Could you speak more slowly?', he: 'תוכל לדבר יותר לאט?' }
      ]
    },
    {
      id: 'hero', title: 'שיחה כמו גיבור', icon: '🦸', kind: 'sentences',
      tip: 'דוברי אנגלית משתמשים הרבה בביטויים מוכנים. תלמד אותם כמו "חתיכה אחת" — זה סוד השטף!',
      items: [
        { en: 'Nice to meet you', he: 'נעים להכיר' },
        { en: 'It depends on the weather', he: 'זה תלוי במזג האוויר' },
        { en: 'I have been living here for five years', he: 'אני גר כאן כבר חמש שנים' },
        { en: 'If I had more time I would travel', he: 'אם היה לי יותר זמן, הייתי מטייל' },
        { en: 'I am looking forward to seeing you', he: 'אני מצפה לראות אותך' },
        { en: 'What do you do for a living?', he: 'במה אתה עובד?' },
        { en: 'I am not sure what you mean', he: 'אני לא בטוח למה אתה מתכוון' },
        { en: 'Let me think about it', he: 'תן לי לחשוב על זה' },
        { en: 'That makes sense', he: 'זה הגיוני' },
        { en: 'I could not agree more', he: 'אני מסכים לגמרי' },
        { en: 'Thanks for your help', he: 'תודה על העזרה' },
        { en: 'Have a nice day', he: 'יום טוב' }
      ]
    }
  ];

  // Rank titles shown as the player levels up (index = rank level).
  const RANKS = [
    { xp: 0, title: 'אפס', en: 'Zero', icon: '🥚' },
    { xp: 60, title: 'מתחיל', en: 'Beginner', icon: '🐣' },
    { xp: 200, title: 'לומד', en: 'Learner', icon: '🐥' },
    { xp: 450, title: 'מדבר', en: 'Speaker', icon: '🗣️' },
    { xp: 800, title: 'מתקדם', en: 'Advanced', icon: '🦅' },
    { xp: 1300, title: 'שוטף', en: 'Fluent', icon: '🌟' },
    { xp: 2000, title: 'גיבור', en: 'Hero', icon: '🦸' }
  ];

  const api = { UNITS, RANKS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Z2H_DATA = api;
})(typeof window !== 'undefined' ? window : globalThis);
