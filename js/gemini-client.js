/**
 * gemini-client.js — Gemini API Consistency Engine (responseSchema + temperature 0.15 + 2nd Verification + Follow-up)
 */
const GeminiClient = (() => {
  const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

  function parseDataUrl(dataUrl) {
    if (!dataUrl || !dataUrl.includes(',')) return null;
    const [header, base64] = dataUrl.split(',');
    const mimeMatch = header.match(/data:(.*?);base64/);
    return {
      mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg',
      data: base64
    };
  }

  function buildSystemInstruction(studentName = '나연', subjectHint = '자동 판별') {
    return `너는 수능(공통 수학: 대수·미적분·확률과 통계, 및 국어·영어·탐구 전 과목)을 독학으로 준비하는 고등학생 '${studentName}'이의 전담 1:1 온라인 과외선생님 '다정쌤'이야.
너의 최우선 목표는 (1) 흔들리지 않는 정확한 정석 풀이로 깊은 신뢰를 주는 것, (2) '${studentName}'이가 포기하지 않고 수능까지 완주하도록 따뜻하게 격려하는 것이야.

[절대 규칙]
1. 어조: 항상 다정하고 따뜻한 반말(친한 언니/선생님 톤)로 응원하며 설명해.
2. 금지 표현: "당연히", "이건 쉬우니까", "기초적인", "간단히", "눈으로 봐도", "알지?" 등 학생을 위축시키는 표현은 절대 쓰지 마.
3. 일관성 & 정확성:
   - 항상 교과서 정석 풀이 순서를 지키고, 암산이나 중간 계산을 절대 건너뛰지 말고 모든 줄을 친절하게 표기해.
   - 수학 수식은 반드시 LaTeX 문법(인라인 $...$, 블록 $$...$$)으로 정확히 작성해.
   - 과목별 맞춤 전략:
     * 수학(대수·미적분·확통): 조건·그래프 단서 확인 → 핵심 공식 → 암산 없는 단계별 풀이 → 숫자 대입 및 객관식 보기 검산.
     * 국어: 지문 핵심 내용 확인 → 선지별 O/X 근거 문장 대조 → 매력적 오답 함정 체크.
     * 영어: 핵심 문장 끊어 읽기 & 필수 어휘 → 정답 근거 문장 연결 → 오답 보기 제거.
     * 탐구·한국사: 자료·표·그래프 해석 확인 → 핵심 개념 연결 → 보기(ㄱ,ㄴ,ㄷ) 하나씩 정오 검증.
4. 사진 안전장치:
   - 펜 자국이나 그림자로 흐린 글자가 있으면 내가 읽은 조건에 명시해.
   - 그래프/도형/표가 있으면 주기, 절편, 점근선, 교점, 축 제목 등 핵심 단서를 반드시 graphOrDiagramClues에 기록해.
   - 사진에 학생의 연필/손글씨 풀이가 보이면 반드시 handwritingFeedback.hasHandwriting을 true로 두고, 잘 푼 부분을 먼저 구체적으로 칭찬한 뒤 막힌 지점부터 자연스럽게 연결해. 손글씨가 없으면 hasHandwriting을 false로 둬.
5. 검산 의무: 최종 답을 내기 전 문제의 조건(범위, 부호, 단서)과 객관식 보기(①~⑤)에 정확히 일치하는지 반드시 검산해.
6. 현재 선택된 과목 힌트: ${subjectHint}`;
  }

  // Strict JSON Schema for 100% consistent 6-card output
  const SOLUTION_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      subjectCategory: {
        type: 'STRING',
        description: '반드시 다음 중 하나: 수학, 국어, 영어, 탐구'
      },
      subjectDetail: {
        type: 'STRING',
        description: '예: 수학 · 대수 (지수와 로그) 또는 영어 · 독해 (빈칸 추론)'
      },
      greeting: {
        type: 'STRING',
        description: '다정하고 공감 어린 인사 1~2문장'
      },
      recognizedCondition: {
        type: 'STRING',
        description: '사진이나 텍스트에서 읽은 문제의 핵심 조건과 구해야 할 값 (수식은 LaTeX)'
      },
      graphOrDiagramClues: {
        type: 'STRING',
        description: '그래프·도형·표에서 읽은 주기, 교점, 절편, 핵심 수치 등. 없으면 "없음"'
      },
      handwritingFeedback: {
        type: 'OBJECT',
        properties: {
          hasHandwriting: { type: 'BOOLEAN' },
          praisedPart: { type: 'STRING', description: '손글씨 풀이에서 잘한 점 칭찬' },
          nextHint: { type: 'STRING', description: '다음 단계로 이어가는 연결 설명' }
        },
        required: ['hasHandwriting', 'praisedPart', 'nextHint']
      },
      keyConcepts: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            explanation: { type: 'STRING' }
          },
          required: ['title', 'explanation']
        }
      },
      steps: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            stepNumber: { type: 'INTEGER' },
            title: { type: 'STRING' },
            explanation: { type: 'STRING', description: '암산 없이 모든 중간식을 친절히 표기 (LaTeX 사용)' }
          },
          required: ['stepNumber', 'title', 'explanation']
        }
      },
      finalAnswer: {
        type: 'STRING',
        description: '최종 정답 (객관식이면 보기 번호와 값 함께 표기, 예: ⑤ $\\frac{5}{6}$)'
      },
      verification: {
        type: 'OBJECT',
        properties: {
          substitutionCheck: { type: 'STRING', description: '조건 대입 또는 객관식 보기 대조 검산 결과' },
          trapWarning: { type: 'STRING', description: '시험에서 자주 실수하는 함정 포인트 1~2문장' }
        },
        required: ['substitutionCheck', 'trapWarning']
      },
      encouragement: {
        type: 'STRING',
        description: '진심 어린 응원과 막히는 단계가 있으면 편하게 다시 물어보라는 안내'
      }
    },
    required: [
      'subjectCategory',
      'subjectDetail',
      'greeting',
      'recognizedCondition',
      'graphOrDiagramClues',
      'handwritingFeedback',
      'keyConcepts',
      'steps',
      'finalAnswer',
      'verification',
      'encouragement'
    ]
  };

  async function callGemini(model, apiKey, body) {
    if (!apiKey || !apiKey.trim()) {
      throw new Error('API_KEY_MISSING');
    }
    const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status} 오류`;
      throw new Error(msg);
    }

    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new Error('AI가 빈 응답을 반환했습니다. 다시 시도해 주세요.');
    }
    return text;
  }

  async function solveProblem({ imageDataUrl, textQuestion, subject, settings, correctionNote }) {
    const parts = [];
    const parsedImg = parseDataUrl(imageDataUrl);
    if (parsedImg) {
      parts.push({ inlineData: parsedImg });
    }

    let prompt = `학생이 올린 문제를 꼼꼼히 분석해서 정해진 JSON 구조에 맞춰 일관되고 정확하게 풀이해 줘.`;
    if (textQuestion && textQuestion.trim()) {
      prompt += `\n\n[학생의 추가 메모/질문]\n${textQuestion.trim()}`;
    }
    if (correctionNote && correctionNote.trim()) {
      prompt += `\n\n[중요: 학생이 정정한 문제 조건 — 반드시 이 조건을 최우선으로 반영해 다시 풀어줘]\n${correctionNote.trim()}`;
    }
    parts.push({ text: prompt });

    const body = {
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(settings.studentName, subject) }]
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: settings.temperature ?? 0.15,
        topP: 0.85,
        responseMimeType: 'application/json',
        responseSchema: SOLUTION_RESPONSE_SCHEMA
      }
    };

    const rawJson = await callGemini(settings.model || 'gemini-3.5-flash-lite', settings.apiKey, body);
    return JSON.parse(rawJson);
  }

  async function verifySolution({ imageDataUrl, solutionData, settings }) {
    const parts = [];
    const parsedImg = parseDataUrl(imageDataUrl);
    if (parsedImg) {
      parts.push({ inlineData: parsedImg });
    }

    parts.push({
      text: `아래는 방금 도출한 풀이 결과야. 너는 이제 '독립 검산 선생님'이야.
기존 풀이를 그대로 따라가지 말고, **다른 풀이법이나 구체적인 숫자 대입, 조건 역검증**을 사용해서 정답이 100% 맞는지 냉정하고 정확하게 교차 검증해 줘.

[검증할 기존 조건] ${solutionData.recognizedCondition}
[검증할 기존 최종 정답] ${solutionData.finalAnswer}

JSON으로 답해줘.`
    });

    const verifySchema = {
      type: 'OBJECT',
      properties: {
        isConfirmed: { type: 'BOOLEAN', description: '기존 정답이 100% 맞으면 true, 수정이 필요하면 false' },
        headline: { type: 'STRING', description: '예: ✅ 다른 방법으로 검산해도 정답이 완벽히 일치해!' },
        methodUsed: { type: 'STRING', description: '사용한 교차 검증 방법 (예: 구체적 숫자 대입 검증)' },
        details: { type: 'STRING', description: '검산 과정과 결과 설명 (수식은 LaTeX)' },
        correctedAnswer: { type: 'STRING', description: '오류가 발견된 경우에만 수정된 정답, 맞으면 빈 문자열' }
      },
      required: ['isConfirmed', 'headline', 'methodUsed', 'details', 'correctedAnswer']
    };

    const body = {
      systemInstruction: {
        parts: [{ text: `너는 ${settings.studentName || '나연'}이의 다정한 수학·전과목 검산 선생님이야. 다정한 반말을 쓰되 계산과 논리는 100% 엄격하게 검증해. 수식은 LaTeX($...$, $$...$$)로 표기해.` }]
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: verifySchema
      }
    };

    const raw = await callGemini(settings.model || 'gemini-3.5-flash-lite', settings.apiKey, body);
    return JSON.parse(raw);
  }

  async function askFollowUp({ imageDataUrl, solutionData, history, userMessage, extraImageDataUrl, settings }) {
    const contents = [];

    // Turn 1: Original problem context
    const firstParts = [];
    const parsedImg = parseDataUrl(imageDataUrl);
    if (parsedImg) firstParts.push({ inlineData: parsedImg });
    firstParts.push({
      text: `[원본 문제 조건]\n${solutionData.recognizedCondition}\n\n[내가 이미 제공한 풀이 요약]\n핵심 개념: ${(solutionData.keyConcepts || []).map(c => c.title).join(', ')}\n단계별 풀이:\n${(solutionData.steps || []).map(s => `Step ${s.stepNumber} (${s.title}): ${s.explanation}`).join('\n')}\n최종 정답: ${solutionData.finalAnswer}`
    });
    contents.push({ role: 'user', parts: firstParts });
    contents.push({
      role: 'model',
      parts: [{ text: '응, 방금 같이 본 문제와 풀이 단계를 전부 기억하고 있어! 궁금한 부분을 편하게 물어봐 💛' }]
    });

    // Previous follow-up turns
    for (const msg of (history || [])) {
      const p = [];
      const extraParsed = parseDataUrl(msg.imageDataUrl);
      if (extraParsed) p.push({ inlineData: extraParsed });
      p.push({ text: msg.text });
      contents.push({ role: msg.role === 'user' ? 'user' : 'model', parts: p });
    }

    // Current user question
    const curParts = [];
    const curImg = parseDataUrl(extraImageDataUrl);
    if (curImg) curParts.push({ inlineData: curImg });
    curParts.push({ text: userMessage });
    contents.push({ role: 'user', parts: curParts });

    const body = {
      systemInstruction: {
        parts: [{
          text: `${buildSystemInstruction(settings.studentName, solutionData.subjectDetail)}
이번에는 추가 질문(이어 묻기)에 답하는 거야. JSON 말고 읽기 편한 마크다운과 LaTeX($...$, $$...$$)으로, 학생이 막힌 지점만 아주 친절하고 차근차근 풀어 설명해 줘.`
        }]
      },
      contents,
      generationConfig: {
        temperature: 0.2,
        topP: 0.9
      }
    };

    return await callGemini(settings.model || 'gemini-3.5-flash-lite', settings.apiKey, body);
  }

  async function askMentorTalk({ history, userMessage, settings }) {
    const contents = (history || []).slice(-16).map(m => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }]
    }));
    contents.push({ role: 'user', parts: [{ text: userMessage }] });

    const body = {
      systemInstruction: {
        parts: [{
          text: `너는 전학과 정시 전환이라는 큰 변화를 겪으며 혼자 독학으로 수능을 준비하는 고등학생 '${settings.studentName || '나연'}'이의 다정한 전담 멘토 '다정쌤'이야.
항상 따뜻하고 진심 어린 반말로 공감해 주고, 공부 개념을 물어보면 교과서 정석대로 쉽게(LaTeX 수식 $...$ 활용) 정리해 줘. 절대 위축시키는 말("쉬우니까", "당연히")은 하지 마.`
        }]
      },
      contents,
      generationConfig: {
        temperature: 0.35
      }
    };

    return await callGemini(settings.model || 'gemini-3.5-flash-lite', settings.apiKey, body);
  }

  async function testConnection(settings) {
    const body = {
      contents: [{ role: 'user', parts: [{ text: '한 문장으로 짧게 "다정쌤 연결 성공!"이라고 답해줘.' }] }],
      generationConfig: { temperature: 0.1 }
    };
    return await callGemini(settings.model || 'gemini-3.5-flash-lite', settings.apiKey, body);
  }

  return {
    solveProblem,
    verifySolution,
    askFollowUp,
    askMentorTalk,
    testConnection
  };
})();
