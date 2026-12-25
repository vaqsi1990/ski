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

function getLessonTypeWord(lessonType: string, locale: WhatsAppLocale): string {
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
    return `Здравствуйте${name ? `, ${name}` : ''}! Напоминаем о вашем уроке по ${typeWord} в Ski Rent Fanatic (Гудаури).\nДата и время: ${startTime}–${endTime}${datePart}${instructorLine}\nБронь: ${bookingNumber}\nПожалуйста, подойдите за 15 минут до начала. До встречи!`
  }

  if (locale === 'ka') {
    const instructorLine = teacherName ? `\nინსტრუქტორი: ${teacherName}` : ''
    return `გამარჯობა${name ? `, ${name}` : ''}! შეგახსენებთ თქვენს ${typeWord} გაკვეთილს Ski Rent Fanatic-ში (გუდაური).\nდრო: ${startTime}–${endTime}${datePart}${instructorLine}\nჯავშანი: ${bookingNumber}\nგთხოვთ მობრძანდეთ 15 წუთით ადრე. შეხვედრამდე!`
  }

  const instructorLine = teacherName ? `\nInstructor: ${teacherName}` : ''
  return `Hello${name ? ` ${name}` : ''}! Reminder about your ${typeWord} lesson with Ski Rent Fanatic (Gudauri).\nTime: ${startTime}–${endTime}${datePart}${instructorLine}\nBooking: ${bookingNumber}\nPlease arrive 15 minutes early. See you on the slopes!`
}

export function buildReturnReminderMessage(params: {
  locale: WhatsAppLocale
  customerName: string
  bookingNumber: string
  isOverdue?: boolean
}): string {
  const { locale, customerName, bookingNumber, isOverdue } = params
  const name = customerName.trim() || ''

  if (locale === 'ru') {
    if (isOverdue) {
      return `Здравствуйте${name ? `, ${name}` : ''}! Напоминаем о возврате арендованного снаряжения в Ski Rent Fanatic (бронь ${bookingNumber}). Срок аренды уже истёк — пожалуйста, сообщите, когда сможете принести снаряжение или если хотите продлить аренду. Спасибо!`
    }
    return `Здравствуйте${name ? `, ${name}` : ''}! Напоминаем, что сегодня до 17:00 ожидается возврат снаряжения в Ski Rent Fanatic (бронь ${bookingNumber}). Если планируете продлить аренду, просто напишите нам. Спасибо!`
  }

  if (locale === 'ka') {
    if (isOverdue) {
      return `გამარჯობა${name ? `, ${name}` : ''}! შეგახსენებთ აღჭურვილობის დაბრუნებას Ski Rent Fanatic-ში (ჯავშანი ${bookingNumber}). გაქირავების ვადა ამოწურულია — გთხოვთ მოგვწეროთ როდის შეძლებთ დაბრუნებას ან თუ გსურთ გაგრძელება. მადლობა!`
    }
    return `გამარჯობა${name ? `, ${name}` : ''}! შეგახსენებთ, რომ დღეს 17:00-მდე ველოდებით აღჭურვილობის დაბრუნებას Ski Rent Fanatic-ში (ჯავშანი ${bookingNumber}). თუ გსურთ გაგრძელება, მოგვწერეთ. მადლობა!`
  }

  if (isOverdue) {
    return `Hello${name ? ` ${name}` : ''}! Friendly reminder regarding your equipment return at Ski Rent Fanatic (booking ${bookingNumber}). Your rental period has ended — please let us know when you can bring it back or if you'd like to extend. Thank you!`
  }
  return `Hello${name ? ` ${name}` : ''}! Friendly reminder that your equipment return at Ski Rent Fanatic (booking ${bookingNumber}) is due today by 17:00. Please message us if you'd like to extend your rental. Thank you!`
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
