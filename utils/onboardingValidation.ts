import { isCalendarDateWithinBounds, parseCalendarDate } from './calendarDate';

interface AnswerableQuestion {
  key: string;
  inputType: 'text' | 'number' | 'single-choice' | 'multiple-choice' | 'date';
  isSubheading?: boolean;
  notSureText?: string;
}

export function isQuestionAnswered(question: AnswerableQuestion, answer: unknown, today = new Date()): boolean {
  // Birth control and concern groups are optional multi-select sections.
  // Lifestyle headings also contain inputs, whose single-choice answers are required.
  if (question.isSubheading && question.inputType === 'multiple-choice') return true;
  if (answer === null && question.notSureText) return true;
  switch (question.inputType) {
    case 'text':
    case 'single-choice':
      return typeof answer === 'string' && answer.trim().length > 0;
    case 'number':
      return typeof answer === 'number' && Number.isFinite(answer) && answer > 0;
    case 'date':
      return isCalendarDateWithinBounds(
        parseCalendarDate(answer), undefined,
        question.key === 'lastPeriodDate' ? today : undefined,
      );
    case 'multiple-choice':
      return Array.isArray(answer) && answer.length > 0;
  }
}
