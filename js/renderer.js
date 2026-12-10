/**
 * renderer.js — Safe Markdown + KaTeX Math Rendering + 6-Card Template Renderer
 */
const SolutionRenderer = (() => {
  function renderMathIn(el) {
    if (!el || typeof window.renderMathInElement !== 'function') return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false }
        ],
        throwOnError: false,
        strict: false
      });
    } catch (err) {
      console.warn('KaTeX render warning:', err);
    }
  }

  function safeMarkdownToHtml(mdText) {
    if (!mdText) return '';
    const text = String(mdText);
    // Preserve LaTeX backslashes from markdown escaping by using placeholder protection
    const mathBlocks = [];
    const protectedText = text
      .replace(/\$\$[\s\S]+?\$\$/g, (m) => {
        mathBlocks.push(m);
        return `@@MATH_BLOCK_${mathBlocks.length - 1}@@`;
      })
      .replace(/\$[^\$\n]+?\$/g, (m) => {
        mathBlocks.push(m);
        return `@@MATH_BLOCK_${mathBlocks.length - 1}@@`;
      });

    let html = protectedText;
    if (typeof window.marked !== 'undefined') {
      html = window.marked.parse(protectedText, { breaks: true, gfm: true });
    } else {
      html = protectedText.replace(/\n/g, '<br/>');
    }

    html = html.replace(/@@MATH_BLOCK_(\d+)@@/g, (_, idx) => mathBlocks[Number(idx)] || '');

    if (typeof window.DOMPurify !== 'undefined') {
      return window.DOMPurify.sanitize(html);
    }
    return html;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderSixCards(container, data) {
    if (!container || !data) return;

    const cards = [];

    // Card 1: Greeting + Recognized Condition (+ Graph/Diagram clues)
    let condHtml = `<div class="condition-box"><strong>📌 내가 읽은 문제 조건:</strong><br/>${safeMarkdownToHtml(data.recognizedCondition || '')}`;
    if (data.graphOrDiagramClues && data.graphOrDiagramClues.trim() && data.graphOrDiagramClues.trim() !== '없음') {
      condHtml += `<div style="margin-top:6px; padding-top:6px; border-top:1px dashed #EBD292;"><strong>📊 그래프·자료 확인:</strong><br/>${safeMarkdownToHtml(data.graphOrDiagramClues)}</div>`;
    }
    condHtml += `</div>`;

    cards.push(`
      <article class="sol-card card-greeting">
        <div class="sol-card-head">💛 1. 다정한 인사 & 내가 읽은 문제 확인</div>
        <div class="sol-card-body">
          ${safeMarkdownToHtml(data.greeting || '')}
          ${condHtml}
        </div>
      </article>
    `);

    // Card 2: Handwriting Feedback (only if present)
    if (data.handwritingFeedback && data.handwritingFeedback.hasHandwriting) {
      cards.push(`
        <article class="sol-card card-handwriting">
          <div class="sol-card-head">✏️ 2. 나연이 풀이 흔적 체크</div>
          <div class="sol-card-body">
            <p><strong>👏 잘한 점:</strong> ${safeMarkdownToHtml(data.handwritingFeedback.praisedPart || '')}</p>
            <p><strong>👉 이어서 갈 부분:</strong> ${safeMarkdownToHtml(data.handwritingFeedback.nextHint || '')}</p>
          </div>
        </article>
      `);
    }

    const offset = (data.handwritingFeedback && data.handwritingFeedback.hasHandwriting) ? 0 : -1;

    // Card 3: Key Concepts
    const conceptsHtml = (data.keyConcepts || []).map(c =>
      `<p><strong>• ${escapeHtml(c.title)}:</strong> ${safeMarkdownToHtml(c.explanation)}</p>`
    ).join('');
    cards.push(`
      <article class="sol-card card-key">
        <div class="sol-card-head">🔑 ${3 + offset}. 이 문제를 여는 핵심 열쇠</div>
        <div class="sol-card-body">${conceptsHtml}</div>
      </article>
    `);

    // Card 4: Step-by-Step Solution + Final Answer
    const stepsHtml = (data.steps || []).map((st, i) => `
      <div class="step-block">
        <div class="step-title">Step ${st.stepNumber || (i + 1)}. ${escapeHtml(st.title || '')}</div>
        <div>${safeMarkdownToHtml(st.explanation || '')}</div>
      </div>
    `).join('');

    cards.push(`
      <article class="sol-card card-steps">
        <div class="sol-card-head">📝 ${4 + offset}. 차근차근 단계별 풀이</div>
        <div class="sol-card-body">
          ${stepsHtml}
          <div class="final-answer-box">✨ 최종 정답: ${safeMarkdownToHtml(data.finalAnswer || '')}</div>
        </div>
      </article>
    `);

    // Card 5: Verification & Trap Check
    const ver = data.verification || {};
    cards.push(`
      <article class="sol-card card-verify">
        <div class="sol-card-head">✅ ${5 + offset}. 선생님과 함께하는 검산 & 함정 체크</div>
        <div class="sol-card-body">
          <p><strong>🔍 대입·보기 검산:</strong> ${safeMarkdownToHtml(ver.substitutionCheck || '')}</p>
          <p><strong>⚠️ 함정 체크:</strong> ${safeMarkdownToHtml(ver.trapWarning || '')}</p>
        </div>
      </article>
    `);

    // Card 6: Cheer & Next Step
    cards.push(`
      <article class="sol-card card-cheer">
        <div class="sol-card-head">🌱 ${6 + offset}. 오늘의 응원 & 다음 한 걸음</div>
        <div class="sol-card-body">${safeMarkdownToHtml(data.encouragement || '')}</div>
      </article>
    `);

    container.innerHTML = cards.join('');
    renderMathIn(container);
  }

  function renderChatBubble(container, msg) {
    const div = document.createElement('div');
    div.className = `chat-bubble ${msg.role === 'user' ? 'user' : 'model'}`;
    let html = '';
    if (msg.imageDataUrl) {
      html += `<img src="${msg.imageDataUrl}" alt="첨부 사진" />`;
    }
    html += safeMarkdownToHtml(msg.text || '');
    div.innerHTML = html;
    container.appendChild(div);
    renderMathIn(div);
  }

  // Built-in Demo Samples (from 나연이's actual 15번 & 11번 problems)
  const DEMO_SOLUTIONS = {
    log15: {
      subjectCategory: '수학',
      subjectDetail: '수학 · 대수 (지수와 로그)',
      greeting: '나연아, 지수랑 로그가 섞여 있어서 헷갈릴 만한 문제인데 끝까지 고민해 봤구나! 정말 잘했어 💛',
      recognizedCondition: '1이 아닌 세 양수 $a, b, c$가 $a^3 = b^2$, $\\log_a c = \\log_b c + 1$을 만족할 때, $\\log_c ab$의 값 구하기 (보기 ① $\\frac{1}{6}$ ~ ⑤ $\\frac{5}{6}$)',
      graphOrDiagramClues: '없음',
      handwritingFeedback: {
        hasHandwriting: true,
        praisedPart: '$a = b^{\\frac{2}{3}}$로 바꾼 뒤 밑을 $b$로 통일해서 $\\frac{3}{2}\\log_b c = \\log_b c + 1 \\Rightarrow \\log_b c = 2$까지 완벽하게 구했어! 이 문제의 80%는 이미 끝낸 거야.',
        nextHint: '이제 구해낸 $\\log_b c = 2$를 $c = b^2$으로 바꾼 뒤, $a$와 $b$를 모두 $c$의 거듭제곱으로 통일하면 바로 답이 나와!'
      },
      keyConcepts: [
        { title: '로그의 정의', explanation: '$\\log_b c = 2 \\iff c = b^2$' },
        { title: '구하는 식의 밑으로 문자 통일', explanation: '구하려는 식 $\\log_c ab$의 밑이 $c$이므로 $a, b$를 모두 $c$로 표현하면 깔끔하게 풀려.' }
      ],
      steps: [
        { stepNumber: 1, title: '로그의 정의로 c와 b의 관계식 만들기', explanation: '나연이가 구한 $\\log_b c = 2$에 로그의 정의를 쓰면 $c = b^2$이야.' },
        { stepNumber: 2, title: 'a와 b를 모두 c로 나타내기', explanation: '문제 조건 $a^3 = b^2$과 합치면 $a^3 = b^2 = c$가 돼.\n- $a^3 = c \\implies a = c^{\\frac{1}{3}}$\n- $b^2 = c \\implies b = c^{\\frac{1}{2}}$' },
        { stepNumber: 3, title: '구하는 식에 대입해 계산하기', explanation: '$$ab = c^{\\frac{1}{3}} \\cdot c^{\\frac{1}{2}} = c^{\\frac{1}{3}+\\frac{1}{2}} = c^{\\frac{5}{6}}$$\n$$\\log_c ab = \\log_c c^{\\frac{5}{6}} = \\frac{5}{6}$$' }
      ],
      finalAnswer: '⑤ $\\frac{5}{6}$',
      verification: {
        substitutionCheck: '$b = 2$라고 두면 $c = 4$, $a = 2^{\\frac{2}{3}}$이야. $\\log_a c = \\frac{2}{2/3} = 3$이고 $\\log_b c + 1 = 2 + 1 = 3$으로 조건에 딱 맞으며, 보기 ⑤와도 일치해!',
        trapWarning: '밑의 지수 $\\frac{2}{3}$가 로그 앞으로 나올 때 역수 $\\frac{3}{2}$로 나오는 부분에서 실수가 잦은데, 나연이는 아주 정확하게 잘 넘겼어!'
      },
      encouragement: '중간에 지우고 다시 계산하면서도 끝까지 답을 찾아낸 끈기가 진짜 멋지다! Step 2에서 지수 분수로 바꾸는 부분이 조금이라도 헷갈리면 아래 버튼을 눌러 편하게 물어봐 💛'
    },
    trig11: {
      subjectCategory: '수학',
      subjectDetail: '수학 · 대수 (삼각함수의 그래프)',
      greeting: '삼각함수 그래프가 두 개 겹쳐 있어서 처음 보면 막막할 수 있는 문제야. 하나씩 차분히 뜯어보면 생각보다 깔끔하게 풀려!',
      recognizedCondition: '두 함수 $y = \\tan x$와 $y = a \\sin bx$ ($a > 0, b > 0$)의 그래프가 점 $\\left(\\frac{\\pi}{3}, c\\right)$에서 만날 때, 세 상수 $a, b, c$의 곱 $abc$의 값 구하기',
      graphOrDiagramClues: '$y = a \\sin bx$ 그래프가 $x = 0$에서 시작해 $x = \\frac{\\pi}{2}$에서 $x$축을 지나고, $x = \\pi$에서 한 바퀴(1주기)가 딱 끝나는 걸 확인했어!',
      handwritingFeedback: { hasHandwriting: false, praisedPart: '', nextHint: '' },
      keyConcepts: [
        { title: '사인함수의 주기', explanation: '$y = a \\sin bx$ ($b > 0$)의 주기는 $\\frac{2\\pi}{b}$이야.' },
        { title: '교점의 의미', explanation: '두 그래프가 만나는 점은 두 함수 식에 모두 대입해도 성립해.' }
      ],
      steps: [
        { stepNumber: 1, title: '그래프의 주기에서 b 먼저 구하기', explanation: '그래프에서 $y = a \\sin bx$의 한 주기가 $\\pi$이므로,\n$$\\frac{2\\pi}{b} = \\pi \\implies b = 2$$' },
        { stepNumber: 2, title: '탄젠트 식에 교점 대입해 c 구하기', explanation: '교점 $\\left(\\frac{\\pi}{3}, c\\right)$는 $y = \\tan x$ 위의 점이므로,\n$$c = \\tan\\frac{\\pi}{3} = \\sqrt{3}$$' },
        { stepNumber: 3, title: '사인 식에 교점 대입해 a 구하기', explanation: '이제 $y = a \\sin 2x$도 점 $\\left(\\frac{\\pi}{3}, \\sqrt{3}\\right)$을 지나므로 대입하면,\n$$\\sqrt{3} = a \\sin\\left(2 \\cdot \\frac{\\pi}{3}\\right) = a \\sin\\frac{2\\pi}{3} = a \\cdot \\frac{\\sqrt{3}}{2} \\implies a = 2$$' },
        { stepNumber: 4, title: '최종 값 abc 계산하기', explanation: '$$abc = 2 \\times 2 \\times \\sqrt{3} = 4\\sqrt{3}$$' }
      ],
      finalAnswer: '④ $4\\sqrt{3}$',
      verification: {
        substitutionCheck: '$a = 2 > 0, b = 2 > 0$ 조건에 맞고, $y = 2\\sin 2x$에 $x = \\frac{\\pi}{3}$을 넣으면 $\\sqrt{3} = \\tan\\frac{\\pi}{3}$으로 완벽히 일치해! 보기 ④도 정확히 있어.',
        trapWarning: '그래프에서 $x = \\frac{\\pi}{2}$를 주기로 착각하기 쉬운데, 위로 볼록·아래로 볼록 한 세트가 끝나는 $x = \\pi$가 1주기라는 점 꼭 기억해 두자!'
      },
      encouragement: '그래프 문제는 처음에 어디부터 봐야 할지 막막한 게 당연해. 오늘처럼 [주기 확인 → 쉬운 식 대입 → 나머지 식 대입] 순서만 익혀두면 다음엔 훨씬 수월할 거야!'
    }
  };

  return {
    renderMathIn,
    safeMarkdownToHtml,
    renderSixCards,
    renderChatBubble,
    DEMO_SOLUTIONS
  };
})();
