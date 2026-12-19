// Curated from the owner’s 2 December 2026 knowledge reference.
// These notes describe business concepts. Live records and implemented help are maintained separately.
const businessReference = [
  [/^(?:tell me about |what is |explain )?(?:the )?(?:accadio business|accadio bakery|accadio business context|accadio brands|accadio business overview)[?.!]*$/i, [
    'ACCADIO — The Bake Cafe covers cakes, bakery and café operations. Caramello and Lavanya Bakery are related brands. Use the saved business settings for current branch details and the brand on each order or invoice.',
    'ACCADIO — The Bake Cafe-il cake, bakery, café operations undu. Caramello-um Lavanya Bakery-um related brands aanu. Current branch details Business Settings-il check cheyyuka.',
    'ACCADIO — The Bake Cafe കേക്ക്, ബേക്കറി, കഫേ പ്രവർത്തനങ്ങൾ കൈകാര്യം ചെയ്യുന്നു. Caramello, Lavanya Bakery എന്നിവ ബന്ധപ്പെട്ട ബ്രാൻഡുകളാണ്. നിലവിലെ ശാഖാ വിവരങ്ങൾക്ക് ബിസിനസ് ക്രമീകരണങ്ങൾ പരിശോധിക്കുക.'
  ]],
  [/^(?:(?:what is|explain) (?:the )?)?(?:difference between cake and bake production|cake vs\.? bake production|cake and bake production|bakery product examples)[?.!]*$/i, [
    'Cake production covers standard and custom cakes, including weight, flavour, design and icing messages. Bake production often runs in batches for items such as sponge cake, bread, buns and cookies. Confirm current products and availability in the app.',
    'Cake production-il weight, flavour, design, icing message ulla cakes aanu. Bake production-il sponge cake, bread, bun, cookies pole batch items aanu. Current stock app-il check cheyyuka.',
    'കേക്ക് നിർമ്മാണത്തിൽ ഭാരം, ഫ്ലേവർ, ഡിസൈൻ, ഐസിങ് സന്ദേശം എന്നിവ പ്രധാനമാണ്. ബേക്ക് നിർമ്മാണത്തിൽ സ്‌പോഞ്ച് കേക്ക്, ബ്രെഡ്, ബൺ, കുക്കീസ് എന്നിവ ബാച്ചുകളായി തയ്യാറാക്കാറുണ്ട്. നിലവിലെ ലഭ്യത ആപ്പിൽ പരിശോധിക്കുക.'
  ]],
  [/^(?:what is |explain )?(?:signature )?cloud cake(?: variants)?[?.!]*$/i, [
    'The ACCADIO business reference lists two Cloud Cake variants, Signature Milk and Signature Cocoa. Check current availability and pricing before promising either variant.',
    'ACCADIO reference-il Cloud Cake variants Signature Milk, Signature Cocoa aanu. Current availability-um price-um confirm cheyyuka.',
    'ACCADIO ബിസിനസ് റഫറൻസിൽ Cloud Cake-ന്റെ രണ്ടു വകഭേദങ്ങളുണ്ട്. Signature Milk, Signature Cocoa. നിലവിലെ വിലയും ലഭ്യതയും സ്ഥിരീകരിക്കുക.'
  ]],
  [/^(?:what is |explain )?(?:the )?(?:difference between a branch transfer and a retail sale|branch transfer vs\.? retail sale)[?.!]*$/i, [
    'A branch transfer moves stock between locations. A retail sale is a customer transaction. Keep the two separate when reviewing sales so the transfer and the eventual sale aren’t counted twice.',
    'Branch transfer-il stock oru branch-il ninnum mattoru branch-ilekku pokum. Retail sale customer transaction aanu. Randum separate aayi nokkuka.',
    'ശാഖാ കൈമാറ്റം സ്റ്റോക്ക് ഒരു ശാഖയിൽ നിന്ന് മറ്റൊന്നിലേക്ക് മാറ്റുന്നു. റീട്ടെയിൽ വിൽപ്പന ഉപഭോക്താവുമായുള്ള ഇടപാടാണ്. വിൽപ്പന കണക്കിൽ രണ്ടും വേർതിരിക്കുക.'
  ]],
  [/^(?:what is |explain )?(?:the )?(?:difference between recorded and verified payments?|recorded vs\.? verified payments?)[?.!]*$/i, [
    'Recorded means someone entered a payment. Verified means an authorised Admin checked it. Rider cash handover is a separate step. Check the order’s payment history for the actual balance and verification state.',
    'Recorded ennal payment enter cheythu. Verified ennal authorised Admin check cheythu. Rider cash handover vere step aanu. Actual balance order-il check cheyyuka.',
    'Recorded എന്നത് പേയ്‌മെന്റ് രേഖപ്പെടുത്തി എന്നാണ്. Verified എന്നത് അധികാരമുള്ള Admin അത് പരിശോധിച്ചു എന്നാണ്. റൈഡർ പണം കൈമാറുന്നത് വേറൊരു ഘട്ടമാണ്. നിലവിലെ ബാലൻസ് ഓർഡറിൽ പരിശോധിക്കുക.'
  ]]
];

export function businessKnowledge(question) {
  const topic = question.trim().replace(/[?.!]+$/,'')
    .replace(/\s+(?:entha|enthaan|enthanu|ariyamo|എന്താണ്|എന്തൊക്കെ)$/i,'')
    .replace(/^(cloud cake) വകഭേദങ്ങൾ$/i,'$1 variants');
  return businessReference.find(([pattern]) => pattern.test(topic))?.[1];
}
