export type WhatsAppLocale = 'en' | 'ru' | 'ka'

export function normalizeWhatsAppLocale(locale?: string | null): WhatsAppLocale {
  const value = (locale ?? '').trim().toUpperCase()
  if (value === 'RU' || value === 'RUSSIAN') return 'ru'
  if (value === 'KA' || value === 'GEORGIAN') return 'ka'
  return 'en'
}

export function normalizeWhatsAppDigits(phone?: string | null): string | null {
  if (!phone) return null
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 9 && digits.startsWith('5')) {
    digits = `995${digits}`
  }
  if (digits.length < 7) return null
  return digits
}

export function buildWhatsAppUrl(phone?: string | null, text?: string): string | null {
  const digits = normalizeWhatsAppDigits(phone)
  if (!digits) return null
  if (text && text.trim()) {
    return `https://wa.me/${digits}?text=${encodeURIComponent(text.trim())}`
  }
  return `https://wa.me/${digits}`
}

export function getLessonTypeWord(lessonType: string, locale: WhatsAppLocale): string {
  const isSki = lessonType.toUpperCase() === 'SKI'
  if (locale === 'ru') return isSki ? 'лыжам' : 'сноуборду'
  if (locale === 'ka') return isSki ? 'თხილამურების' : 'სნოუბორდის'
  return isSki ? 'ski' : 'snowboard'
}

export function buildLessonReminderMessage(params: {
  locale: WhatsAppLocale
  customerName: string
  dateYmd?: string
  startTime: string
  endTime: string
  lessonType: string
  teacherName?: string | null
  bookingNumber: string
}): string {
  const { locale, customerName, dateYmd, startTime, endTime, lessonType, teacherName, bookingNumber } = params
  const name = customerName.trim() || ''
  const typeWord = getLessonTypeWord(lessonType, locale)
  const datePart = dateYmd ? ` (${dateYmd})` : ''

  if (locale === 'ru') {
    const instructorLine = teacherName ? `\nИнструктор: ${teacherName}` : ''
    return `Здравствуйте${name ? `, ${name}` : ''}! Напоминаем о вашем уроке по ${typeWord} в Ski Rent Fanatic (Гудаури).\nДата и время: ${startTime}–${endTime}${datePart}${instructorLine}\nБронь: ${bookingNumber}\nОбратите внимание, что оплата производится напрямую инструктору. До встречи!`
  }

  if (locale === 'ka') {
    const instructorLine = teacherName ? `\nინსტრუქტორი: ${teacherName}` : ''
    return `გამარჯობა${name ? `, ${name}` : ''}! შეგახსენებთ თქვენს ${typeWord} გაკვეთილს Ski Rent Fanatic-ში (გუდაური).\nდრო: ${startTime}–${endTime}${datePart}${instructorLine}\nჯავშანი: ${bookingNumber}\nგაითვალისწინეთ, რომ გადახდა ხდება უშუალოდ ინსტრუქტორთან. შეხვედრამდე!`
  }

  const instructorLine = teacherName ? `\nInstructor: ${teacherName}` : ''
  return `Hello${name ? ` ${name}` : ''}! Reminder about your ${typeWord} lesson with Ski Rent Fanatic (Gudauri).\nTime: ${startTime}–${endTime}${datePart}${instructorLine}\nBooking: ${bookingNumber}\nKindly note that payment is made directly to the instructor. See you!`
}

export function buildPickupReminderMessage(params: {
  locale: WhatsAppLocale
  customerName: string
  bookingNumber: string
  isTomorrow?: boolean
}): string {
  const { locale, customerName, bookingNumber, isTomorrow } = params
  const name = customerName.trim() || ''

  if (locale === 'ru') {
    const dayWord = isTomorrow ? 'завтра' : 'сегодня'
    return `Здравствуйте${name ? `, ${name}` : ''}! Напоминаем о получении снаряжения ${dayWord} в Ski Rent Fanatic (Гудаури).\nБронь: ${bookingNumber}\nВы можете подойти накануне вечером или утром в день аренды, чтобы у вас было больше времени на катание. До встречи!`
  }

  if (locale === 'ka') {
    const dayWord = isTomorrow ? 'ხვალ' : 'დღეს'
    return `გამარჯობა${name ? `, ${name}` : ''}! შეგახსენებთ აღჭურვილობის აღებას ${dayWord} Ski Rent Fanatic-ში (გუდაური).\nჯავშანი: ${bookingNumber}\nშეგიძლიათ მობრძანდეთ წინა საღამოს ან იმავე დღეს დილით, რომ სასრიალოდ მეტი დრო დაგრჩეთ. შეხვედრამდე!`
  }

  const dayWord = isTomorrow ? 'tomorrow' : 'today'
  return `Hello${name ? ` ${name}` : ''}! Friendly reminder about your equipment pickup ${dayWord} at Ski Rent Fanatic (Gudauri).\nBooking: ${bookingNumber}\nYou are welcome to arrive the evening before or on the morning of the same day so you have more time for skiing. See you!`
}

export function buildAgreementMessage(params: {
  locale: WhatsAppLocale
  customerName: string
  referenceLabel?: string
  agreementUrl: string
}): string {
  const { locale, customerName, referenceLabel, agreementUrl } = params
  const name = customerName.trim() || ''
  const ref = referenceLabel ? ` (${referenceLabel})` : ''

  if (locale === 'ru') {
    return `Здравствуйте${name ? `, ${name}` : ''}! Чтобы быстрее получить снаряжение в Ski Rent Fanatic${ref}, пожалуйста, подпишите договор аренды заранее по ссылке:\n${agreementUrl}`
  }

  if (locale === 'ka') {
    return `გამარჯობა${name ? `, ${name}` : ''}! Ski Rent Fanatic-ში${ref} აღჭურვილობის სწრაფად მისაღებად, გთხოვთ წინასწარ მოაწეროთ ხელი ხელშეკრულებას ამ ბმულზე:\n${agreementUrl}`
  }

  return `Hello${name ? ` ${name}` : ''}! To speed up your pickup at Ski Rent Fanatic${ref}, please sign your rental agreement in advance using this link:\n${agreementUrl}`
}
