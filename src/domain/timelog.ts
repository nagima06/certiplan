// 실제 학습 시간 기록 — REQ-PRG-007
// 한 학습 항목에 여러 번 공부한 시간을 분 단위로 기록하고 합산한다. 예상 시간(estimated_minutes)과 분리 저장.
import type { StudyTask, StudyTimeLog } from './types'

export const LOG_MIN = 1
export const LOG_MAX = 720 // 한 번 기록 최대 12시간
export const TASK_ACTUAL_MAX = 1440 // 한 학습 항목 합계 최대 24시간

export function validateLogMinutes(minutes: number, existingTotal: number): string | null {
  if (!Number.isInteger(minutes)) return '공부 시간은 분 단위 정수로 입력하세요.'
  if (minutes < LOG_MIN || minutes > LOG_MAX) return `한 번에 ${LOG_MIN}~${LOG_MAX}분 범위로 입력하세요.`
  if (existingTotal + minutes > TASK_ACTUAL_MAX) return `한 학습 항목의 실제 공부 시간 합계는 ${TASK_ACTUAL_MAX}분(24시간)을 넘을 수 없습니다.`
  return null
}

export function logsOf(task: Pick<StudyTask, 'id'>, logs: StudyTimeLog[]): StudyTimeLog[] {
  return logs.filter((l) => l.task_id === task.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** 기록 합계. 기록이 하나도 없으면 null (실제 시간 미입력) */
export function sumLogs(logs: StudyTimeLog[]): number | null {
  return logs.length === 0 ? null : logs.reduce((s, l) => s + l.minutes, 0)
}

/** 기록이 바뀐 뒤 작업의 actual_minutes 를 다시 계산 (DB 트리거와 같은 규칙) */
export function withActualFromLogs(task: StudyTask, allLogs: StudyTimeLog[]): StudyTask {
  const mine = logsOf(task, allLogs)
  return mine.length === 0 ? task : { ...task, actual_minutes: sumLogs(mine) }
}
