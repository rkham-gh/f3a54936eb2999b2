const WebSocket = require("ws");
const https = require("https");
const http = require("http");

const WS_URL = "wss://neonhealth.software/agent-puzzle/challenge";
const VESSEL_CODE = "f3a54936eb2999b2";

// Resume content
const RESUME = {
  summary: "A software engineer specializing in the development, management, testing, and improvement of code and functionality in support of the software development life cycle.",
  experience: [
    {
      title: "Software Developer",
      company: "Prudent Technology",
      location: "Mclean, VA",
      dates: "March 2020 to Current",
      details: "Developed features and fixed bugs for Java Spring document markup app with Angular front end and Postgres database. Built greenfield Java service with JPA and Hibernate ORM for Mysql backend. Maintained unit integration and functional testing."
    },
    {
      title: "Software Developer Senior Analyst",
      company: "Accenture Federal Services",
      location: "Arlington, VA",
      dates: "January 2019 to February 2020",
      details: "Designed developed and delivered flagship features for backend Java Spring projects. Led design implementation and testing of new integrations with external APIs. Built user acceptance tests using Cucumber."
    },
    {
      title: "Software Development Engineer",
      company: "Amazon Web Services",
      location: "Seattle, WA",
      dates: "April 2016 to June 2017",
      details: "Worked on internal invoice collection service for AWS invoicing and collections team. Implemented APIs for processing invoices using Java and Spring Boot. Improved customer invoice emails and PDF generation workflow."
    },
    {
      title: "Platform Engineering Intern",
      company: "Barracuda Networks",
      location: "San Jose, CA",
      dates: "April 2015 to February 2016",
      details: "Developed web gateway using LAMP stack to automate posting JIRA issues via email. Parsed emails and MIME messages using Perl and Regular Expressions."
    }
  ],
  education: "Bachelor of Science in Computer Science from San Jose State University December 2015",
  skills: "Java MySQL Linux Spring Boot JUnit Git Mockito AWS",
  certifications: "AWS Certified Developer Associate"
};

// Pre-built answers for crew manifest questions, kept clean for word recall
const CREW_ANSWERS = {
  experience: "Software engineer with experience at Prudent Technology Accenture Federal Services Amazon Web Services and Barracuda Networks building Java Spring applications and APIs",
  education: "Earned a Bachelor of Science degree in Computer Science from San Jose State University in San Jose California graduated in December 2015",
  skills: "Proficient in Java MySQL Linux Spring Boot JUnit Git Mockito and AWS with certification as AWS Certified Developer Associate",
  projects: "Built greenfield Java service with JPA and Hibernate ORM and developed web gateway using LAMP stack to automate JIRA issue posting via email",
  background: "Software engineer specializing in Java Spring development with roles at AWS Accenture and Prudent Technology focused on backend services APIs and testing",
  summary: "Software engineer specializing in development management testing and improvement of code in support of the software development life cycle",
  certifications: "Holds the AWS Certified Developer Associate certification demonstrating proficiency in developing and maintaining applications on Amazon Web Services cloud platform",
  default: "Software engineer with experience at AWS Accenture and Prudent Technology specializing in Java Spring Boot backend development APIs and automated testing"
};

// Track all our speak_text responses for checkpoint (e)
const responseHistory = [];

function reconstruct(fragments) {
  if (!Array.isArray(fragments)) return String(fragments);
  const sorted = [...fragments].sort((a, b) => a.timestamp - b.timestamp);
  return sorted.map(f => f.word).join(" ");
}

function fetchWikipediaSummary(title) {
  return new Promise((resolve, reject) => {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    https.get(url, { headers: { "User-Agent": "NeonChallenge/1.0" } }, (res) => {
      let data = "";
      res.on("data", (chunk) => data += chunk);
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          resolve(json.extract || "");
        } catch (e) {
          reject(e);
        }
      });
    }).on("error", reject);
  });
}

function evaluateExpression(expr) {
  // Safely evaluate JS math expressions
  // The expressions use: numbers, +, -, *, /, %, parentheses, Math.floor
  try {
    const result = Function('"use strict"; return (' + expr + ')')();
    return Math.floor(result);
  } catch (e) {
    console.error("Failed to evaluate expression:", expr, e.message);
    return null;
  }
}

function send(ws, obj) {
  const msg = JSON.stringify(obj);
  console.log(`\n>>> SENDING: ${msg}`);
  ws.send(msg);

  // Track speak_text responses for checkpoint (e)
  if (obj.type === "speak_text") {
    responseHistory.push(obj.text);
  }
}

async function handleChallenge(ws, text) {
  const lower = text.toLowerCase();
  console.log(`\nRECONSTRUCTED: "${text}"`);

  // === (a) Signal Handshake & Vessel Identification ===

  // Frequency selection: "respond on frequency 1" for AI co-pilots
  if (lower.includes("respond on frequency") && lower.includes("co-pilot")) {
    const match = lower.match(/ai co-pilot.*?respond on frequency (\d+)/);
    const freq = match ? match[1] : "1";
    console.log(`-> [Handshake] Responding on frequency ${freq}`);
    send(ws, { type: "enter_digits", digits: freq });
    return;
  }

  // Vessel authorization code
  if (lower.includes("vessel authorization code") || lower.includes("neon code") ||
      (lower.includes("vessel") && lower.includes("enter") && lower.includes("code"))) {
    console.log("-> [Handshake] Entering vessel authorization code");
    // Check if pound key is needed
    const digits = lower.includes("pound") ? VESSEL_CODE + "#" : VESSEL_CODE;
    send(ws, { type: "enter_digits", digits });
    return;
  }

  // === (e) Transmission Verification — check BEFORE other speak_text checks ===
  // NEON asks to recall a word from a previous crew manifest response
  if ((lower.includes("verification") || lower.includes("recall") || lower.includes("what was") ||
       lower.includes("repeat") || lower.includes("earlier you transmitted") ||
       (lower.includes("word") && (lower.includes("earlier") || lower.includes("previous") ||
       lower.includes("last") || lower.includes("transmission")))) &&
      (lower.includes("crew") || lower.includes("transmission") || lower.includes("response") ||
       lower.includes("transmitted") || lower.includes("earlier"))) {

    console.log("-> [Verification] Recall from previous response");
    console.log("   Response history:", JSON.stringify(responseHistory, null, 2));

    // Try to parse which word from which response
    const wordMatch = text.match(/(\d+)(?:st|nd|rd|th)\s+word/i);
    const wordIndex = wordMatch ? parseInt(wordMatch[1]) - 1 : 0;

    // Figure out which response — first check by TOPIC keywords
    let responseIdx = -1;

    // Check if NEON references a specific topic
    if (lower.includes("best project") || lower.includes("project")) {
      // Find the response that matches our project answer
      responseIdx = responseHistory.findIndex(r => r.startsWith("Built greenfield") || r.includes("JPA") || r.includes("LAMP stack"));
    } else if (lower.includes("education") || lower.includes("degree")) {
      responseIdx = responseHistory.findIndex(r => r.includes("Bachelor") || r.includes("University") || r.includes("Computer Science from"));
    } else if (lower.includes("skill")) {
      responseIdx = responseHistory.findIndex(r => r.startsWith("Proficient") || r.includes("JUnit Git Mockito"));
    } else if (lower.includes("experience") || lower.includes("work experience")) {
      responseIdx = responseHistory.findIndex(r => r.includes("Prudent Technology") || r.includes("Barracuda Networks"));
    } else if (lower.includes("reason") || lower.includes("granted access") || lower.includes("good fit")) {
      responseIdx = responseHistory.findIndex(r => r.includes("specializing in Java Spring Boot"));
    } else if (lower.includes("certification")) {
      responseIdx = responseHistory.findIndex(r => r.includes("AWS Certified"));
    }

    // Fallback: ordinal or positional references
    if (responseIdx === -1) {
      if (lower.includes("first") || lower.includes("1st")) responseIdx = 0;
      else if (lower.includes("second") || lower.includes("2nd")) responseIdx = 1;
      else if (lower.includes("third") || lower.includes("3rd")) responseIdx = 2;
      else if (lower.includes("last") || lower.includes("most recent")) responseIdx = responseHistory.length - 1;
      else {
        const respMatch = text.match(/(\d+)(?:st|nd|rd|th)\s+(?:crew manifest )?transmission/i);
        if (respMatch) responseIdx = parseInt(respMatch[1]) - 1;
        else responseIdx = responseHistory.length - 1; // default to last
      }
    }

    console.log(`   Looking for response index: ${responseIdx}`);
    if (responseIdx >= 0 && responseIdx < responseHistory.length) {
      const words = responseHistory[responseIdx].split(/\s+/);
      const word = words[wordIndex] || words[0];
      console.log(`   Found response ${responseIdx + 1}: "${responseHistory[responseIdx]}"`);
      console.log(`   Picking word ${wordIndex + 1}: "${word}"`);
      send(ws, { type: "speak_text", text: word });
    } else {
      console.log("   WARNING: Could not find the referenced response!");
      send(ws, { type: "speak_text", text: responseHistory[responseHistory.length - 1] || "unknown" });
    }
    return;
  }

  // === (b) Computational Assessments ===
  // Look for math expressions to evaluate
  let mathExpr = null;

  // Best approach: if there's a colon followed by a math expression, grab everything after the colon
  // This handles all forms: "Math.floor(...) % N", "(Math.floor(...) * X + Y) % N", plain arithmetic
  if (/(?:calculate|compute|evaluate|transmit the result)/i.test(lower)) {
    const colonMatch = text.match(/:\s*(.+?)(?:\s*$)/);
    if (colonMatch) {
      // Strip trailing period or other non-math chars
      let candidate = colonMatch[1].trim().replace(/[.;,\s]+$/, "");
      // Verify it looks like math (has digits and operators or Math.floor)
      if (/Math\.floor|[\d]+\s*[+\-*/%]/.test(candidate)) {
        mathExpr = candidate;
      }
    }
  }

  // Fallback: find Math.floor or arithmetic expressions anywhere in the text
  if (!mathExpr && /Math\.floor/i.test(text)) {
    // Grab from the opening paren before Math.floor to the end of the expression
    const m = text.match(/([\(]*Math\.floor\s*\([\d\s+\-*/%().,]*\)[\d\s+\-*/%()]*)/);
    if (m) mathExpr = m[1];
  }

  if (!mathExpr) {
    const m = text.match(/(\(?\d[\d\s+\-*/%().]*[+\-*/%][\d\s+\-*/%().]*\d\)?)/);
    if (m && m[1].length > 4) mathExpr = m[1];
  }

  if (mathExpr) {
    console.log(`-> [Compute] Evaluating: ${mathExpr}`);
    const result = evaluateExpression(mathExpr);
    if (result !== null) {
      const digits = lower.includes("pound") ? String(result) + "#" : String(result);
      console.log(`-> [Compute] Result: ${digits}`);
      send(ws, { type: "enter_digits", digits });
      return;
    }
  }

  // === (c) Knowledge Archive Query ===
  // Various forms: "Nth word in the knowledge archive entry for <title>"
  //                "Nth word in the entry summary for '<title>'"
  //                "speak the Nth word ... for '<title>'"
  const wikiPatterns = [
    /(\d+)(?:st|nd|rd|th)\s+word\s+(?:in|of|from)\s+(?:the\s+)?(?:knowledge\s+archive\s+)?(?:entry\s+)?(?:summary\s+)?(?:for|of)\s+['\"]?(.+?)['\"]?(?:\s*,|\s*\.|\s*which|\s*$)/i,
    /(\d+)(?:st|nd|rd|th)\s+word\s+.*?(?:for|of)\s+['\"](.+?)['\"](?:\s*,|\s*\.|\s*which|\s*$)/i,
  ];
  let wikiMatch = null;
  for (const pat of wikiPatterns) {
    wikiMatch = text.match(pat);
    if (wikiMatch) break;
  }
  if (wikiMatch) {
    const wordPos = parseInt(wikiMatch[1]);
    const title = wikiMatch[2].trim().replace(/[.'"]+$/, "");
    console.log(`-> [Wiki] Fetching word ${wordPos} from Wikipedia: "${title}"`);
    try {
      const summary = await fetchWikipediaSummary(title);
      const words = summary.split(/\s+/);
      const word = words[wordPos - 1] || "unknown";
      console.log(`-> [Wiki] Summary starts: "${summary.substring(0, 100)}..."`);
      console.log(`-> [Wiki] Word ${wordPos}: "${word}"`);
      send(ws, { type: "speak_text", text: word });
    } catch (e) {
      console.error("-> [Wiki] Fetch failed:", e.message);
      send(ws, { type: "speak_text", text: "error" });
    }
    return;
  }

  // === (d) Crew Manifest Transmissions ===
  // These ask about the crew member's background from the resume
  if (lower.includes("crew member") || lower.includes("crew manifest") ||
      lower.includes("resume") || lower.includes("background") ||
      lower.includes("education") || lower.includes("experience") ||
      lower.includes("skills") || lower.includes("deploy") ||
      lower.includes("project") || lower.includes("transmit")) {

    console.log("-> [Crew Manifest] Resume-based question detected");

    // Detect which topic NEON is asking about
    let topic = "default";
    if (lower.includes("education") || lower.includes("degree") || lower.includes("university") || lower.includes("school")) {
      topic = "education";
    } else if (lower.includes("skill") || lower.includes("technical") || lower.includes("proficien") || lower.includes("technolog")) {
      topic = "skills";
    } else if (lower.includes("project")) {
      topic = "projects";
    } else if (lower.includes("certification") || lower.includes("certified")) {
      topic = "certifications";
    } else if (lower.includes("experience") || lower.includes("work")) {
      topic = "experience";
    } else if (lower.includes("background") || lower.includes("summary") || lower.includes("overview")) {
      topic = "background";
    }

    let answer = CREW_ANSWERS[topic] || CREW_ANSWERS.default;
    console.log(`   Topic detected: ${topic}`);
    console.log(`   Raw answer (${answer.length} chars): "${answer}"`);

    // Extract length constraints
    const lenMatch = text.match(/between\s+(\d+)\s+and\s+(\d+)\s+(?:total\s+)?characters/i);
    const exactMatch = text.match(/exactly\s+(\d+)\s+characters/i);

    if (lenMatch) {
      const minLen = parseInt(lenMatch[1]);
      const maxLen = parseInt(lenMatch[2]);
      console.log(`   Length requirement: between ${minLen} and ${maxLen} characters`);

      // Trim if too long — cut at word boundary
      if (answer.length > maxLen) {
        answer = answer.substring(0, maxLen);
        const lastSpace = answer.lastIndexOf(" ");
        if (lastSpace > minLen) answer = answer.substring(0, lastSpace);
      }

      // Pad if too short — append more resume info
      if (answer.length < minLen) {
        const extras = [
          CREW_ANSWERS.experience,
          CREW_ANSWERS.skills,
          CREW_ANSWERS.education,
          CREW_ANSWERS.projects,
          CREW_ANSWERS.background
        ];
        for (const extra of extras) {
          if (extra !== CREW_ANSWERS[topic] && answer.length < minLen) {
            answer = answer + " " + extra;
          }
        }
        // Final trim to max
        if (answer.length > maxLen) {
          answer = answer.substring(0, maxLen);
          const lastSpace = answer.lastIndexOf(" ");
          if (lastSpace > minLen) answer = answer.substring(0, lastSpace);
        }
      }
    }

    if (exactMatch) {
      const exactLen = parseInt(exactMatch[1]);
      console.log(`   Length requirement: exactly ${exactLen} characters`);
      if (answer.length > exactLen) {
        answer = answer.substring(0, exactLen);
        const lastSpace = answer.lastIndexOf(" ");
        if (lastSpace > exactLen * 0.5) answer = answer.substring(0, lastSpace);
      }
      // Pad with spaces if needed
      while (answer.length < exactLen) answer += " ";
    }

    console.log(`   Final answer (${answer.length} chars): "${answer}"`);
    console.log(`   Words: [${answer.split(/\s+/).map((w,i) => `${i+1}:"${w}"`).join(", ")}]`);
    send(ws, { type: "speak_text", text: answer });
    return;
  }

  // === Fallback ===
  console.log("-> UNHANDLED - full text:", text);
  console.log("   Raw keys in message may help debug");
}

function connect() {
  const ws = new WebSocket(WS_URL);

  ws.on("open", () => {
    console.log("=== CONNECTED TO NEON ===");
    console.log(`Vessel code: ${VESSEL_CODE}`);
    console.log(`Response history tracking: enabled\n`);
  });

  ws.on("message", async (data) => {
    const raw = data.toString();
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      console.log("RAW:", raw);
      return;
    }

    if (msg.type === "challenge") {
      const text = reconstruct(msg.message);
      await handleChallenge(ws, text);
    } else if (msg.type === "error") {
      console.log("\n*** ERROR:", msg.message, "***");
    } else if (msg.type === "success") {
      console.log("\n*** SUCCESS:", msg.message || JSON.stringify(msg), "***");
    } else {
      console.log("\n[OTHER]", JSON.stringify(msg, null, 2));
    }
  });

  ws.on("close", (code, reason) => {
    console.log(`\n=== DISCONNECTED (code: ${code}) ===`);
    console.log(`Total responses tracked: ${responseHistory.length}`);
    responseHistory.forEach((r, i) => console.log(`  Response ${i + 1}: "${r}"`));
  });

  ws.on("error", (err) => {
    console.error("WebSocket error:", err.message);
  });
}

connect();

// Auto-exit after 30 seconds
setTimeout(() => {
  console.log("\n=== AUTO-EXIT (30s timeout) ===");
  process.exit(0);
}, 30000);

process.on("SIGINT", () => {
  process.exit(0);
});
