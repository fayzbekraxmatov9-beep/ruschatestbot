const { Telegraf, Markup } = require('telegraf');
const fs = require('fs');
const path = require('path');

// Bot tokeni
const token = '9053676535:AAHNOje2J_m-WTRtykq2ufdsrs25w8Q7ugA';
const bot = new Telegraf(token);

// Ustoz sozlamalari (yangi ustoz: @LShIFRPA)
const TEACHER_USERNAME = 'LShIFRPA';
let TEACHER_CHAT_ID = null; // Ustoz botga birinchi marta start bosishi bilan avtomatik ulanadi

const USERS_FILE = path.join(__dirname, 'users.json');
const QUESTIONS_FILE = path.join(__dirname, 'questions.json');
const PROGRESS_FILE = path.join(__dirname, 'user_progress.json');

// Foydalanuvchilar bazasi
function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    }
  } catch (e) {
    console.error("Fayl o'qishda xatolik:", e);
  }
  return {};
}

function saveUsers(data) {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error("Fayl saqlashda xatolik:", e);
  }
}

// Savollar bazasi (500+ unikal savollar)
let tests = [];
try {
  if (fs.existsSync(QUESTIONS_FILE)) {
    tests = JSON.parse(fs.readFileSync(QUESTIONS_FILE, 'utf8'));
  }
} catch (e) {
  console.error("Savollar faylini yuklashda xatolik:", e);
}

// Foydalanuvchi yechgan savollari tarixini saqlash (faylda qoladi, bot o'chib yonsa ham yo'qolmaydi!)
function loadProgress() {
  try {
    if (fs.existsSync(PROGRESS_FILE)) {
      return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'));
    }
  } catch (e) {}
  return {};
}

function saveProgress(data) {
  try {
    fs.writeFileSync(PROGRESS_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {}
}

let userProgress = loadProgress();
let users = loadUsers();
const registrationState = new Map();

// Hech qachon takrorlanmaydigan savol tanlash funksiyasi
function getNextUniqueQuestion(userId) {
  const userIdStr = String(userId);
  if (!userProgress[userIdStr]) {
    userProgress[userIdStr] = [];
  }

  const answeredIds = new Set(userProgress[userIdStr]);
  const availableQuestions = tests.filter(q => !answeredIds.has(q.id));

  // Agar hamma 500+ savollarni yechib bo'lgan bo'lsa
  if (availableQuestions.length === 0) {
    userProgress[userIdStr] = [];
    saveProgress(userProgress);
    const randomIndex = Math.floor(Math.random() * tests.length);
    const selected = tests[randomIndex];
    userProgress[userIdStr].push(selected.id);
    saveProgress(userProgress);
    return { question: selected, isRestarted: true, answeredCount: 1 };
  }

  // Yechilmagan savollar ichidan tasodifiy tanlash
  const randomIndex = Math.floor(Math.random() * availableQuestions.length);
  const selected = availableQuestions[randomIndex];
  userProgress[userIdStr].push(selected.id);
  saveProgress(userProgress);

  return { question: selected, isRestarted: false, answeredCount: userProgress[userIdStr].length };
}

// Viktorina yuborish
async function sendUniqueQuiz(ctx) {
  const userId = ctx.from.id;
  const { question: item, isRestarted, answeredCount } = getNextUniqueQuestion(userId);

  if (isRestarted) {
    await ctx.reply("🎉 Поздравляем! Вы решили все вопросы из базы! Вопросы начались по второму кругу.");
  }

  const questionTitle = `[Вопрос ${answeredCount}/${tests.length}]\n${item.question}`;

  await ctx.replyWithQuiz(questionTitle, item.options, {
    correct_option_id: item.correct_option_id,
    explanation: item.explanation,
    is_anonymous: false
  });
}

// Asosiy menyu
async function showMainMenu(ctx) {
  await ctx.reply(
    "Главное меню. Выберите нужный раздел ниже 👇",
    Markup.keyboard([
      ["🎲 Начать тест", "📋 Новый вопрос"],
      ["👤 Мой профиль"]
    ]).resize()
  );
}

// /start
bot.start(async (ctx) => {
  const userId = ctx.from.id;
  const username = ctx.from.username;

  if (username && username.toLowerCase() === TEACHER_USERNAME.toLowerCase()) {
    TEACHER_CHAT_ID = userId;
    await ctx.reply("👋 Здравствуйте, Уважаемый Преподаватель! Вы успешно подключены как администратор. При регистрации новых учеников вам будут приходить уведомления.");
  }

  const user = users[userId];

  if (user && user.isRegistered) {
    await ctx.reply(`С возвращением, *${user.name}*! Рады видеть вас снова.`, { parse_mode: 'Markdown' });
    return showMainMenu(ctx);
  }

  registrationState.set(userId, { step: 'AWAIT_NAME' });

  await ctx.reply(
    `Здравствуйте! 👋\n` +
    `Добро пожаловать в бот тестирования по *русскому языку*.\n\n` +
    `В базе собраны сотни уникальных вопросов по грамматике и лексике без повторений!\n\n` +
    `Для начала, пожалуйста, напишите ваше *Имя и Фамилию*:`,
    {
      parse_mode: 'Markdown',
      ...Markup.removeKeyboard()
    }
  );
});

// Matnli xabarlar
bot.on('text', async (ctx, next) => {
  const userId = ctx.from.id;
  const text = ctx.message.text.trim();
  const state = registrationState.get(userId);

  if (state && state.step === 'AWAIT_NAME') {
    state.name = text;
    state.step = 'AWAIT_PHONE';
    registrationState.set(userId, state);

    return ctx.reply(
      `Приятно познакомиться, *${state.name}*!\n\n` +
      `📱 Отправьте свой номер телефона:\n` +
      `• Нажмите кнопку ниже *«📱 Отправить номер телефона»*\n` +
      `• ИЛИ просто напишите свой номер в сообщении (например: +998901234567):`,
      {
        parse_mode: 'Markdown',
        ...Markup.keyboard([
          [Markup.button.contactRequest("📱 Отправить номер телефона")]
        ]).resize()
      }
    );
  }

  if (state && state.step === 'AWAIT_PHONE') {
    const isPhoneLike = /^[+0-9\s-]{7,20}$/.test(text);

    if (isPhoneLike) {
      return completeRegistration(ctx, userId, state, text);
    } else {
      return ctx.reply("Пожалуйста, нажмите кнопку ниже или введите корректный номер телефона (например: +998901234567):");
    }
  }

  return next();
});

// Kontakt
bot.on('contact', async (ctx) => {
  const userId = ctx.from.id;
  const state = registrationState.get(userId);

  if (state && state.step === 'AWAIT_PHONE') {
    const phoneNumber = ctx.message.contact.phone_number;
    return completeRegistration(ctx, userId, state, phoneNumber);
  }
});

async function completeRegistration(ctx, userId, state, phoneNumber) {
  const tgUsername = ctx.from.username ? `@${ctx.from.username}` : "Не указан";

  users[userId] = {
    id: userId,
    name: state.name,
    phone: phoneNumber,
    username: ctx.from.username || null,
    isRegistered: true,
    registeredAt: new Date().toISOString()
  };
  saveUsers(users);
  registrationState.delete(userId);

  if (TEACHER_CHAT_ID) {
    const adminNotification = `🔔 *Зарегистрировался новый ученик!*\n\n` +
      `👤 *Имя:* ${state.name}\n` +
      `📞 *Телефон:* ${phoneNumber}\n` +
      `💬 *Username:* ${tgUsername}\n` +
      `🆔 *Telegram ID:* \`${userId}\``;

    bot.telegram.sendMessage(TEACHER_CHAT_ID, adminNotification, {
      parse_mode: 'Markdown'
    }).catch(err => console.error("Ustozga xabar yuborishda xatolik:", err));
  }

  await ctx.reply(
    `🎉 Поздравляем, *${state.name}*! Вы успешно зарегистрировались.\n` +
    `Теперь вы можете проходить тесты по русскому языку!`,
    { parse_mode: 'Markdown' }
  );

  return showMainMenu(ctx);
}

// Menyu tugmalari
bot.hears(["🎲 Начать тест", "📋 Новый вопрос", "🎲 Testni boshlash", "📋 Yangi savol"], async (ctx) => {
  await sendUniqueQuiz(ctx);
});

// Foydalanuvchi profili
bot.hears(["👤 Мой профиль", "👤 Mening profilim"], async (ctx) => {
  const userId = ctx.from.id;
  const user = users[userId];
  if (!user) return ctx.reply("Вы ещё не зарегистрированы. Нажмите /start для регистрации.");

  const answeredCount = userProgress[String(userId)] ? userProgress[String(userId)].length : 0;

  const profileText = `👤 *Ваш профиль:*\n\n` +
    `🏷 *Имя:* ${user.name}\n` +
    `📞 *Телефон:* ${user.phone}\n` +
    `📊 *Решено уникальных вопросов:* ${answeredCount} / ${tests.length}\n` +
    `🇷🇺 *Язык обучения:* Русский`;

  await ctx.reply(profileText, { parse_mode: 'Markdown' });
});

// Viktorina javob berilganda
bot.on('poll_answer', async (ctx) => {
  const userId = ctx.pollAnswer.user.id;

  await bot.telegram.sendMessage(
    userId,
    "✅ Ответ принят! Нажмите для перехода к следующему вопросу:",
    Markup.inlineKeyboard([
      [Markup.button.callback("Следующий вопрос ➡️", "next_unique_question")]
    ])
  );
});

bot.action("next_unique_question", async (ctx) => {
  await ctx.answerCbQuery();
  await sendUniqueQuiz(ctx);
});

// Xatoliklarni tutish
bot.catch((err, ctx) => {
  console.error(`Xatolik (${ctx?.updateType}):`, err);
});

process.on('uncaughtException', (err) => {
  console.error('uncaughtException:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('unhandledRejection:', reason);
});

// Botni ishga tushirish
bot.launch().then(() => {
  console.log(`Бот успешно запущен! Всего вопросов в базе: ${tests.length}`);
}).catch((err) => {
  console.error("Ошибка запуска:", err);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
