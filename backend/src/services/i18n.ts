import type { Language } from "../types.js";

/**
 * Agent reply templates in the PRD's target MVP languages (English, Hindi,
 * Tamil — "subject to Sarvam testing", per PRD §4). In production these
 * strings (or the underlying intent + slot data) would be handed to Sarvam's
 * text-to-speech; here they're rendered directly into the call transcript.
 * Numbers, dates and invoice numbers are interpolated but not re-localized.
 */

type Vars = Record<string, string | number>;

function fill(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ""));
}

const templates = {
  greeting: {
    en: "I'm an AI assistant calling on behalf of {business}. May I confirm that you handle payments for {customer}?",
    hi: "मैं {business} की ओर से बोल रहा एक AI सहायक हूं। क्या मैं पुष्टि कर सकता हूं कि आप {customer} के भुगतान संभालते हैं?",
    ta: "நான் {business} சார்பாக பேசும் AI உதவியாளர். {customer} நிறுவனத்தின் பணம் செலுத்துதலை நீங்கள் கையாளுகிறீர்களா என்பதை உறுதிப்படுத்தலாமா?",
  },
  noInvoicesToDiscuss: {
    en: "It looks like there's nothing currently due to discuss. Thank you for your time.",
    hi: "ऐसा लगता है कि अभी चर्चा के लिए कुछ भी बकाया नहीं है। आपके समय के लिए धन्यवाद।",
    ta: "இப்போது விவாதிக்க எதுவும் நிலுவையில் இல்லை என்று தெரிகிறது. உங்கள் நேரத்திற்கு நன்றி.",
  },
  presentSingle: {
    en: "Thank you. You have invoice {invoiceNumber} for {amount}. When would you be able to make the payment?",
    hi: "धन्यवाद। आपका चालान {invoiceNumber} {amount} का बकाया है। आप भुगतान कब कर पाएंगे?",
    ta: "நன்றி. உங்கள் விலைப்பட்டியல் {invoiceNumber} {amount} நிலுவையில் உள்ளது. எப்போது பணம் செலுத்த முடியும்?",
  },
  presentMultiple: {
    en: "Thank you. You have {count} overdue invoices totaling {amount}. When would you be able to make the payment?",
    hi: "धन्यवाद। आपके {count} बकाया चालान हैं, कुल {amount}। आप भुगतान कब कर पाएंगे?",
    ta: "நன்றி. உங்களுக்கு {count} நிலுவையிலுள்ள விலைப்பட்டியல்கள் உள்ளன, மொத்தம் {amount}. எப்போது பணம் செலுத்த முடியும்?",
  },
  clarifyPayLinkInvoice: {
    en: "Could you confirm which invoice you'd like the payment link for?",
    hi: "कृपया बताएं कि आपको किस चालान के लिए भुगतान लिंक चाहिए?",
    ta: "எந்த விலைப்பட்டியலுக்கு பணம் செலுத்தும் இணைப்பு வேண்டும் என்பதை உறுதிப்படுத்த முடியுமா?",
  },
  paymentLinkSent: {
    en: "I've emailed you a secure payment link for {amount} against invoice {invoiceNumber}.",
    hi: "मैंने आपको चालान {invoiceNumber} के लिए {amount} का सुरक्षित भुगतान लिंक ईमेल कर दिया है।",
    ta: "விலைப்பட்டியல் {invoiceNumber} க்கான {amount} பாதுகாப்பான பணம் செலுத்தும் இணைப்பை மின்னஞ்சல் செய்துள்ளேன்.",
  },
  clarifyPartialInvoice: {
    en: "Which invoice would you like to make a partial payment on?",
    hi: "आप किस चालान पर आंशिक भुगतान करना चाहेंगे?",
    ta: "எந்த விலைப்பட்டியலில் பகுதி கட்டணம் செலுத்த விரும்புகிறீர்கள்?",
  },
  partialSent: {
    en: "Sure — I've sent a link for {amount} now, and noted the remaining {remainder} for follow-up.",
    hi: "ठीक है — मैंने अभी {amount} के लिए लिंक भेजा है, और शेष {remainder} को फॉलो-अप के लिए नोट कर लिया है।",
    ta: "சரி — இப்போது {amount} க்கான இணைப்பை அனுப்பியுள்ளேன், மீதமுள்ள {remainder} தொடர் நடவடிக்கைக்காக குறிப்பிடப்பட்டுள்ளது.",
  },
  clarifyCommitInvoice: {
    en: "Which invoice is that payment for, and how much?",
    hi: "वह भुगतान किस चालान के लिए है, और कितना है?",
    ta: "அந்த கட்டணம் எந்த விலைப்பட்டியலுக்கானது, எவ்வளவு?",
  },
  commitmentRecorded: {
    en: "Got it — I've recorded that invoice {invoiceNumber} will be paid by {date}.",
    hi: "समझ गया — मैंने दर्ज कर लिया है कि चालान {invoiceNumber} का भुगतान {date} तक कर दिया जाएगा।",
    ta: "புரிந்தது — விலைப்பட்டியல் {invoiceNumber} {date} க்குள் செலுத்தப்படும் என்று பதிவு செய்துள்ளேன்.",
  },
  disputeRecorded: {
    en: "I understand — I've paused collection on {invoiceRef} and flagged it for our accounts team to review.",
    hi: "समझ सकता हूं — मैंने {invoiceRef} पर वसूली रोक दी है और हमारी अकाउंट्स टीम की समीक्षा के लिए चिह्नित कर दिया है।",
    ta: "புரிகிறது — {invoiceRef} மீதான வசூலை நிறுத்தி, எங்கள் கணக்குக் குழு பரிசீலனைக்காக குறிக்கப்பட்டுள்ளது.",
  },
  alreadyPaidRecorded: {
    en: "Thanks for letting us know — I've paused follow-up on that invoice while our team verifies the payment.",
    hi: "बताने के लिए धन्यवाद — हमारी टीम भुगतान सत्यापित करने तक मैंने उस चालान पर फॉलो-अप रोक दिया है।",
    ta: "தெரிவித்ததற்கு நன்றி — எங்கள் குழு கட்டணத்தை சரிபார்க்கும் வரை அந்த விலைப்பட்டியலின் தொடர் நடவடிக்கையை நிறுத்தியுள்ளேன்.",
  },
  invoiceCopySent: {
    en: "I've emailed you a copy of invoice {invoiceNumber}.",
    hi: "मैंने आपको चालान {invoiceNumber} की एक प्रति ईमेल कर दी है।",
    ta: "விலைப்பட்டியல் {invoiceNumber} இன் நகலை மின்னஞ்சல் செய்துள்ளேன்.",
  },
  invoiceCopyNotFound: {
    en: "I don't have a copy on file, so I've raised a request with our team to send one.",
    hi: "मेरे पास फाइल में कोई प्रति नहीं है, इसलिए मैंने हमारी टीम से एक भेजने का अनुरोध किया है।",
    ta: "என் கையில் நகல் இல்லை, எனவே ஒன்றை அனுப்ப எங்கள் குழுவிடம் கோரிக்கை வைத்துள்ளேன்.",
  },
  clarifyInvoiceCopy: {
    en: "I don't see an invoice to send a copy of — could you clarify which one?",
    hi: "मुझे कोई चालान नहीं दिख रहा जिसकी प्रति भेजी जाए — कृपया स्पष्ट करें कि कौन सा?",
    ta: "நகல் அனுப்ப விலைப்பட்டியல் எதுவும் தெரியவில்லை — எது என்பதை தெளிவுபடுத்த முடியுமா?",
  },
  callbackScheduled: {
    en: "No problem — I've scheduled a callback for {date}.",
    hi: "कोई बात नहीं — मैंने {date} के लिए कॉलबैक शेड्यूल कर दिया है।",
    ta: "பரவாயில்லை — {date} அன்று மீண்டும் அழைப்பதற்கு திட்டமிட்டுள்ளேன்.",
  },
  humanOrDiscountRequest: {
    en: "I can't approve a discount or waiver myself, but I've created a request for our accounts team to reach out.",
    hi: "मैं स्वयं छूट या माफी स्वीकृत नहीं कर सकता, लेकिन मैंने हमारी अकाउंट्स टीम से संपर्क करने का अनुरोध बना दिया है।",
    ta: "தள்ளுபடி அல்லது தள்ளுபடி விலக்கை நானே அங்கீகரிக்க முடியாது, ஆனால் எங்கள் கணக்குக் குழு தொடர்பு கொள்ள கோரிக்கை உருவாக்கியுள்ளேன்.",
  },
  optOutAck: {
    en: "Understood — I won't contact this number again, and I've flagged this for our team to review.",
    hi: "समझ गया — मैं इस नंबर पर दोबारा संपर्क नहीं करूंगा, और समीक्षा के लिए हमारी टीम को सूचित कर दिया है।",
    ta: "புரிந்தது — இந்த எண்ணை மீண்டும் தொடர்பு கொள்ள மாட்டேன், எங்கள் குழு பரிசீலனைக்காக இதைக் குறித்துள்ளேன்.",
  },
  wrongRecipientApology: {
    en: "My apologies for the inconvenience — I won't contact this number again.",
    hi: "असुविधा के लिए खेद है — मैं इस नंबर पर दोबारा संपर्क नहीं करूंगा।",
    ta: "சிரமத்திற்கு வருந்துகிறேன் — இந்த எண்ணை மீண்டும் தொடர்பு கொள்ள மாட்டேன்.",
  },
  clarifyUnclear: {
    en: "I want to make sure I log this correctly — could you clarify which invoice and what you'd like to do?",
    hi: "मैं यह सही ढंग से दर्ज करना चाहता हूं — कृपया स्पष्ट करें कि कौन सा चालान और आप क्या करना चाहते हैं?",
    ta: "இதை சரியாக பதிவு செய்ய விரும்புகிறேன் — எந்த விலைப்பட்டியல் மற்றும் என்ன செய்ய விரும்புகிறீர்கள் என்பதை தெளிவுபடுத்த முடியுமா?",
  },
  callClosing: {
    en: "That covers everything on this call. Thank you, and have a good day.",
    hi: "इस कॉल में सब कुछ कवर हो गया। धन्यवाद, आपका दिन शुभ हो।",
    ta: "இந்த அழைப்பில் அனைத்தும் முடிந்தது. நன்றி, நல்ல நாளாக அமையட்டும்.",
  },
} satisfies Record<string, Record<Language, string>>;

export type TemplateKey = keyof typeof templates;

export function t(lang: Language, key: TemplateKey, vars?: Vars): string {
  const set = templates[key];
  const template = set[lang] || set.en;
  return fill(template, vars);
}
