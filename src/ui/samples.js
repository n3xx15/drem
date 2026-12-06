// Example decks seeded on first start.
export const SAMPLE_DECKS = [
 {
  "format": "recallo.deck",
  "version": 1,
  "deck": {
   "id": "ru-basics",
   "name": "Russisch – Grundwortschatz",
   "kind": "language",
   "language": {
    "target": "ru",
    "native": "de"
   }
  },
  "cards": [
   {
    "id": "privet",
    "type": "vocab",
    "term": "приве́т",
    "reading": "priwjét",
    "translation": "hallo",
    "explanation": "informelle Begrüßung"
   },
   {
    "id": "zdravstvuyte",
    "type": "vocab",
    "term": "здра́вствуйте",
    "reading": "sdráßtwujtje",
    "translation": "guten Tag",
    "explanation": "formell; das erste в ist stumm"
   },
   {
    "id": "spasibo",
    "type": "vocab",
    "term": "спаси́бо",
    "reading": "spassíba",
    "translation": "danke"
   },
   {
    "id": "pozhaluysta",
    "type": "vocab",
    "term": "пожа́луйста",
    "reading": "paschálußta",
    "translation": "bitte",
    "explanation": "auch: gern geschehen"
   },
   {
    "id": "da",
    "type": "vocab",
    "term": "да",
    "reading": "da",
    "translation": "ja"
   },
   {
    "id": "net",
    "type": "vocab",
    "term": "нет",
    "reading": "njet",
    "translation": "nein"
   },
   {
    "id": "voda",
    "type": "vocab",
    "term": "вода́",
    "reading": "wadá",
    "translation": "Wasser",
    "explanation": "f."
   },
   {
    "id": "khleb",
    "type": "vocab",
    "term": "хлеб",
    "reading": "chljep",
    "translation": "Brot",
    "explanation": "m.; б am Wortende klingt wie p"
   },
   {
    "id": "moloko",
    "type": "vocab",
    "term": "молоко́",
    "reading": "malakó",
    "translation": "Milch",
    "explanation": "n."
   },
   {
    "id": "kot",
    "type": "vocab",
    "term": "кот",
    "reading": "kot",
    "translation": "Kater",
    "explanation": "m."
   },
   {
    "id": "sobaka",
    "type": "vocab",
    "term": "соба́ка",
    "reading": "sabáka",
    "translation": "Hund",
    "explanation": "f."
   },
   {
    "id": "dom",
    "type": "vocab",
    "term": "дом",
    "reading": "dom",
    "translation": "Haus",
    "explanation": "m."
   },
   {
    "id": "kniga",
    "type": "vocab",
    "term": "кни́га",
    "reading": "kníga",
    "translation": "Buch",
    "explanation": "f."
   },
   {
    "id": "drug",
    "type": "vocab",
    "term": "друг",
    "reading": "druk",
    "translation": "Freund",
    "explanation": "m.; г am Wortende klingt wie k"
   },
   {
    "id": "khorosho",
    "type": "vocab",
    "term": "хорошо́",
    "reading": "charaschó",
    "translation": "gut",
    "explanation": "Adverb"
   },
   {
    "id": "plokho",
    "type": "vocab",
    "term": "пло́хо",
    "reading": "plócha",
    "translation": "schlecht",
    "explanation": "Adverb"
   },
   {
    "id": "bolshoy",
    "type": "vocab",
    "term": "большо́й",
    "reading": "balschój",
    "translation": "groß",
    "explanation": "Adjektiv, m."
   },
   {
    "id": "malenkiy",
    "type": "vocab",
    "term": "ма́ленький",
    "reading": "málenkij",
    "translation": "klein",
    "explanation": "Adjektiv, m."
   },
   {
    "id": "segodnya",
    "type": "vocab",
    "term": "сего́дня",
    "reading": "ssewódnja",
    "translation": "heute",
    "explanation": "г wird hier wie w gesprochen"
   },
   {
    "id": "zavtra",
    "type": "vocab",
    "term": "за́втра",
    "reading": "sáftra",
    "translation": "morgen"
   },
   {
    "id": "govorit",
    "type": "vocab",
    "term": "говори́ть",
    "reading": "gawarít'",
    "translation": "sprechen; reden",
    "explanation": "я говорю́, ты говори́шь"
   },
   {
    "id": "ponimat",
    "type": "vocab",
    "term": "понима́ть",
    "reading": "panimát'",
    "translation": "verstehen",
    "explanation": "я понима́ю"
   },
   {
    "id": "ya",
    "type": "vocab",
    "term": "я",
    "reading": "ja",
    "translation": "ich"
   },
   {
    "id": "ty",
    "type": "vocab",
    "term": "ты",
    "reading": "ty",
    "translation": "du",
    "explanation": "informell"
   },
   {
    "id": "cloze-rad",
    "type": "cloze",
    "text": "Я {{рад}} тебя́ ви́деть.",
    "translation": "Ich freue mich, dich zu sehen.",
    "hint": "froh (m.)"
   }
  ]
 },
 {
  "format": "recallo.deck",
  "version": 1,
  "deck": {
   "id": "ru-grammar-1",
   "name": "Russisch – Grammatik 1",
   "kind": "language",
   "language": {
    "target": "ru",
    "native": "de"
   },
   "tags": [
    "grammar"
   ],
   "source": {
    "generator": "ai",
    "note": "Example deck"
   }
  },
  "cards": [
   {
    "id": "R01",
    "type": "concept",
    "topic": "Aussprache",
    "title": "Unbetontes О klingt wie a",
    "statement": "Ein О, das nicht betont ist, spricht man wie ein a.",
    "explanation": "Nur das betonte О klingt wie ein klares o. Deshalb muss man bei jedem Wort die Betonung mitlernen. Fachbegriff: Akanje.",
    "examples": [
     {
      "text": "хорошо́",
      "reading": "charaschó",
      "translation": "gut"
     },
     {
      "text": "спаси́бо",
      "reading": "spassíba",
      "translation": "danke"
     },
     {
      "text": "Москва́",
      "reading": "maskwá",
      "translation": "Moskau"
     },
     {
      "text": "коро́ва",
      "reading": "karówa",
      "translation": "Kuh"
     }
    ],
    "caution": "Im Ukrainischen bleibt das unbetonte О ein klares o.",
    "exercises": [
     {
      "type": "choice",
      "question": "Wie spricht man „молоко́“ (Milch)?",
      "options": [
       "malakó",
       "molokó",
       "malako"
      ],
      "answer": "malakó"
     },
     {
      "type": "choice",
      "question": "Welches О in „коро́ва“ klingt wie ein klares o?",
      "options": [
       "das erste",
       "das zweite",
       "keins"
      ],
      "answer": "das zweite"
     }
    ]
   },
   {
    "id": "R02",
    "type": "concept",
    "topic": "Aussprache",
    "title": "Weiche Konsonanten",
    "statement": "Vor Е, Ё, И, Ю, Я und vor dem Weichheitszeichen Ь wird ein Konsonant weich gesprochen.",
    "explanation": "Weich heißt: Die Zunge drückt gegen den Gaumen, als käme ein leichtes j hinterher. Fachbegriff: Palatalisierung.",
    "examples": [
     {
      "text": "меня́",
      "reading": "minjá",
      "translation": "mich"
     },
     {
      "text": "тебя́",
      "reading": "tibjá",
      "translation": "dich"
     },
     {
      "text": "Белару́сь",
      "reading": "bjelarús'",
      "translation": "Belarus"
     }
    ],
    "caution": "Bei „спаси́бо“ ist nichts weich: Es heißt spassíba, nicht spjassíba.",
    "exercises": [
     {
      "type": "choice",
      "question": "Welcher Buchstabe macht den Konsonanten davor weich?",
      "options": [
       "Я",
       "А",
       "О"
      ],
      "answer": "Я"
     }
    ]
   },
   {
    "id": "R03",
    "type": "concept",
    "topic": "Satzbau",
    "title": "Kein „sein“ im Präsens",
    "statement": "Im Präsens lässt man das Verb „sein“ einfach weg.",
    "explanation": "Wo im Deutschen „ich bin“ oder „das ist“ steht, stehen im Russischen nur die beiden Wörter nebeneinander. Geschrieben steht manchmal ein Gedankenstrich dazwischen.",
    "examples": [
     {
      "text": "Я Jonas.",
      "reading": "ja jonas",
      "translation": "Ich bin Jonas."
     },
     {
      "text": "Я рад.",
      "reading": "ja rat",
      "translation": "Ich freue mich. (wörtlich: Ich froh.)"
     },
     {
      "text": "Э́то Москва́.",
      "reading": "éta maskwá",
      "translation": "Das ist Moskau."
     }
    ],
    "caution": "In der Vergangenheit und Zukunft braucht man „sein“ wieder.",
    "exercises": [
     {
      "type": "choice",
      "question": "Wie sagt man „Ich bin Claude“?",
      "options": [
       "Я Клод.",
       "Я есть Клод.",
       "Меня Клод."
      ],
      "answer": "Я Клод."
     }
    ]
   },
   {
    "id": "R04",
    "type": "concept",
    "topic": "Geschlecht",
    "title": "Geschlecht an der Endung erkennen",
    "statement": "Nomen auf Konsonant sind meist männlich, auf -а/-я meist weiblich, auf -о/-е meist sächlich.",
    "explanation": "Anders als im Deutschen verrät meist die Endung das Geschlecht. Artikel wie der, die, das gibt es nicht.",
    "examples": [
     {
      "text": "кот",
      "reading": "kot",
      "translation": "Kater (m)"
     },
     {
      "text": "сова́",
      "reading": "sawá",
      "translation": "Eule (f)"
     },
     {
      "text": "у́тро",
      "reading": "útra",
      "translation": "Morgen (n)"
     }
    ],
    "caution": "Männernamen auf -а/-я sind trotzdem männlich, etwa Ва́ся. Wörter auf -ь können männlich oder weiblich sein (Белару́сь ist weiblich).",
    "exercises": [
     {
      "type": "choice",
      "question": "Welches Geschlecht hat „нора́“?",
      "options": [
       "männlich",
       "weiblich",
       "sächlich"
      ],
      "answer": "weiblich"
     },
     {
      "type": "choice",
      "question": "Welches Geschlecht hat „со́лнышко“?",
      "options": [
       "männlich",
       "weiblich",
       "sächlich"
      ],
      "answer": "sächlich"
     }
    ]
   },
   {
    "id": "R05",
    "type": "concept",
    "topic": "Adjektive",
    "title": "Adjektive passen sich dem Geschlecht an",
    "statement": "Adjektive enden männlich auf -ый oder -ой, weiblich auf -ая, sächlich auf -ое.",
    "explanation": "Das Adjektiv steht vor dem Nomen und übernimmt dessen Geschlecht. -ой steht, wenn die Endung betont ist.",
    "examples": [
     {
      "text": "краси́вый кот",
      "reading": "krassíwyj kot",
      "translation": "schöner Kater"
     },
     {
      "text": "краси́вая сова́",
      "reading": "krassíwaja sawá",
      "translation": "schöne Eule"
     },
     {
      "text": "краси́вое у́тро",
      "reading": "krassíwaje útra",
      "translation": "schöner Morgen"
     },
     {
      "text": "тупо́й",
      "reading": "tupój",
      "translation": "dumm (m, Endung betont)"
     }
    ],
    "caution": "Auch bei „Ich bin …“ zählt das Geschlecht der Person: Eine Frau sagt „Я тупа́я“ und „Я ра́да“.",
    "exercises": [
     {
      "type": "choice",
      "question": "Wie heißt „sehr schöne Eule“?",
      "options": [
       "о́чень краси́вая сова́",
       "о́чень краси́вый сова́",
       "о́чень краси́во сова́"
      ],
      "answer": "о́чень краси́вая сова́"
     },
     {
      "type": "choice",
      "question": "Wie heißt „weißer Kater“?",
      "options": [
       "бе́лый кот",
       "бе́лая кот",
       "бе́лое кот"
      ],
      "answer": "бе́лый кот"
     }
    ]
   },
   {
    "id": "R06",
    "type": "concept",
    "topic": "Adverb",
    "title": "Mit -о wird ein Adverb oder „das ist …“",
    "statement": "Ersetzt man die Adjektivendung durch -о, entsteht ein Adverb oder ein Kurzsatz wie „das ist …“.",
    "explanation": "краси́вый beschreibt ein Ding, краси́во beschreibt eine Situation oder wie etwas gemacht ist.",
    "examples": [
     {
      "text": "О́чень краси́во!",
      "reading": "ótschen' krassíwa",
      "translation": "Das ist sehr schön!"
     },
     {
      "text": "хорошо́",
      "reading": "charaschó",
      "translation": "gut (zu хоро́ший)"
     },
     {
      "text": "отли́чно",
      "reading": "atlítschna",
      "translation": "prima (zu отли́чный)"
     }
    ],
    "caution": "Vor einem Nomen steht immer die Adjektivform, nie die -о-Form.",
    "exercises": [
     {
      "type": "choice",
      "question": "Was sagt man, wenn ein Bild schön ist?",
      "options": [
       "Краси́во!",
       "Краси́вый!",
       "Краси́вая!"
      ],
      "answer": "Краси́во!"
     }
    ]
   },
   {
    "id": "R07",
    "type": "concept",
    "topic": "Wortbildung",
    "title": "Verkleinerungsformen",
    "statement": "Endungen wie -ик, -ок, -ка, -енька machen ein Wort klein oder zärtlich.",
    "explanation": "Wie -chen und -lein im Deutschen oder -olus im Lateinischen. Russisch benutzt sie sehr oft, besonders bei Namen und Kosenamen.",
    "examples": [
     {
      "text": "кот → ко́тик",
      "reading": "kot → kótik",
      "translation": "Kater → Kätzchen"
     },
     {
      "text": "дура́к → дурачо́к",
      "reading": "durák → duratschók",
      "translation": "Dummkopf → Dummerchen"
     },
     {
      "text": "Ма́ша → Ма́шенька",
      "reading": "máscha → máschenka",
      "translation": "Mascha → zärtlich"
     }
    ],
    "caution": "Nicht jede Form ist lieb: Ма́шка klingt eher salopp oder frech.",
    "exercises": [
     {
      "type": "choice",
      "question": "Welche Form von Ма́ша ist am zärtlichsten?",
      "options": [
       "Ма́шенька",
       "Ма́шка",
       "Ма́ша"
      ],
      "answer": "Ма́шенька"
     }
    ]
   },
   {
    "id": "R08",
    "type": "concept",
    "topic": "Fälle",
    "title": "Sechs Fälle",
    "statement": "Russisch hat sechs Fälle: Nominativ, Genitiv, Dativ, Akkusativ, Instrumental und Präpositiv.",
    "explanation": "Die ersten vier funktionieren ähnlich wie im Deutschen. Der Instrumental entspricht dem lateinischen Ablativ („mit etwas“), der Präpositiv dem Lokativ und steht nur nach Präpositionen wie в (in) oder о (über). Die Endungen kommen ab Woche 6 als eigene Regeln dazu.",
    "examples": [
     {
      "text": "Э́то Москва́.",
      "reading": "éta maskwá",
      "translation": "Das ist Moskau. (Nominativ)"
     },
     {
      "text": "Я ви́жу Москву́.",
      "reading": "ja wíschu maskwú",
      "translation": "Ich sehe Moskau. (Akkusativ)"
     },
     {
      "text": "в Москве́",
      "reading": "w maskwjé",
      "translation": "in Moskau (Präpositiv)"
     }
    ],
    "caution": "Einen Vokativ gibt es nur noch in Resten wie „Бо́же!“. Der Genitiv wird viel öfter gebraucht als im Deutschen, etwa nach Zahlen und bei Verneinung.",
    "exercises": [
     {
      "type": "choice",
      "question": "Welcher russische Fall entspricht ungefähr dem lateinischen Lokativ?",
      "options": [
       "Präpositiv",
       "Instrumental",
       "Genitiv"
      ],
      "answer": "Präpositiv"
     }
    ]
   }
  ]
 },
 {
  "format": "recallo.deck",
  "version": 1,
  "deck": {
   "id": "sec-basics",
   "name": "IT-Sicherheit – Grundlagen",
   "kind": "general",
   "contentLanguage": "de",
   "description": "Beispielkartei für allgemeine Lerninhalte",
   "tags": [
    "security"
   ],
   "source": {
    "generator": "ai"
   }
  },
  "cards": [
   {
    "id": "sec-001",
    "type": "choice",
    "question": "Welcher Port wird standardmäßig für HTTPS verwendet?",
    "options": [
     "22",
     "80",
     "443",
     "3389"
    ],
    "answer": "443",
    "explanation": "HTTPS nutzt TCP-Port 443, HTTP Port 80."
   },
   {
    "id": "sec-002",
    "type": "choice",
    "question": "Welche Schutzziele bilden die CIA-Triade?",
    "options": [
     "Vertraulichkeit",
     "Integrität",
     "Verfügbarkeit",
     "Anonymität"
    ],
    "answer": [
     "Vertraulichkeit",
     "Integrität",
     "Verfügbarkeit"
    ],
    "explanation": "Confidentiality, Integrity, Availability."
   },
   {
    "id": "sec-003",
    "type": "choice",
    "question": "Was beschreibt Phishing am besten?",
    "options": [
     "Täuschung, um Zugangsdaten zu erlangen",
     "Überlastung eines Servers",
     "Ausnutzen eines Pufferüberlaufs",
     "Abhören eines WLANs"
    ],
    "answer": "Täuschung, um Zugangsdaten zu erlangen"
   },
   {
    "id": "sec-004",
    "type": "text",
    "question": "Wofür steht die Abkürzung MFA?",
    "answer": "Multi-Faktor-Authentifizierung",
    "accept": [
     "Mehr-Faktor-Authentifizierung",
     "Multi-Factor Authentication"
    ],
    "explanation": "Mindestens zwei unabhängige Faktoren: Wissen, Besitz, Inhärenz."
   },
   {
    "id": "sec-005",
    "type": "text",
    "question": "Wie heißt ein Angriff, bei dem Schadcode über Formulareingaben in eine Datenbankabfrage gelangt?",
    "answer": "SQL-Injection",
    "accept": [
     "SQL Injection",
     "SQLi"
    ]
   },
   {
    "id": "sec-006",
    "type": "text",
    "question": "Welches Prinzip besagt, dass jeder nur die Rechte erhält, die er für seine Aufgabe braucht?",
    "answer": "Least Privilege",
    "accept": [
     "Prinzip der minimalen Rechte",
     "Need-to-know",
     "Minimalprinzip"
    ]
   },
   {
    "id": "sec-007",
    "type": "cloze",
    "text": "Ein {{Hash}} ist eine Einwegfunktion: Aus dem Ergebnis lässt sich die Eingabe praktisch nicht zurückrechnen.",
    "options": [
     "Hash",
     "Schlüssel",
     "Zertifikat",
     "Token"
    ]
   },
   {
    "id": "sec-008",
    "type": "concept",
    "topic": "Kryptografie",
    "title": "Symmetrisch vs. asymmetrisch",
    "statement": "Symmetrische Verfahren nutzen einen gemeinsamen Schlüssel, asymmetrische ein Schlüsselpaar aus öffentlichem und privatem Schlüssel.",
    "explanation": "In der Praxis werden beide kombiniert: Asymmetrisch wird ein Sitzungsschlüssel ausgetauscht, die Daten selbst werden symmetrisch verschlüsselt (z. B. bei TLS).",
    "examples": [
     {
      "text": "AES",
      "translation": "symmetrisch"
     },
     {
      "text": "RSA, ECDH",
      "translation": "asymmetrisch"
     }
    ],
    "caution": "Der private Schlüssel darf das eigene System nie verlassen.",
    "exercises": [
     {
      "type": "choice",
      "question": "Welches Verfahren ist symmetrisch?",
      "options": [
       "AES",
       "RSA",
       "ECDSA"
      ],
      "answer": "AES"
     },
     {
      "type": "text",
      "question": "Welcher Schlüssel eines Paares wird veröffentlicht?",
      "answer": "der öffentliche Schlüssel",
      "accept": [
       "öffentlicher Schlüssel",
       "public key",
       "der öffentliche"
      ]
     }
    ]
   }
  ]
 }
];
