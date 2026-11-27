// 사용자 문의 및 오류 제보 — REQ-QLT-008
// 본인 문의만 조회된다 (Supabase RLS: user_id = auth.uid()). 처리 상태·관리자 답변은 관리자만 바꿀 수 있다.
import { MessageSquareWarning, Send } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, SectionTitle, Select } from '../components/ui'
import { INQUIRY_CATEGORY_LABEL, INQUIRY_STATUS_LABEL } from '../data/options'
import type { InquiryCategory } from '../domain/types'
import { formatKoreanDate, toKstDate } from '../lib/date'
import { useApp } from '../store/AppStore'

export default function Support() {
  const { data, createInquiry } = useApp()
  const [category, setCategory] = useState<InquiryCategory>('app_bug')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const titleOk = title.trim().length >= 2 && title.trim().length <= 100
  const contentOk = content.trim().length >= 5 && content.trim().length <= 2000

  return (
    <div className="space-y-6">
      <PageHeader title="문의 · 오류 제보" sub="자격증 정보 오류나 앱 사용 중 문제를 관리자에게 알려 주세요." />
      <Card>
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault()
          if (!titleOk || !contentOk || busy) return
          setBusy(true)
          if (await createInquiry({ category, title, content })) { setTitle(''); setContent('') }
          setBusy(false)
        }}>
          <Field label="문의 유형" htmlFor="q-cat">
            <Select id="q-cat" value={category} onChange={(e) => setCategory(e.target.value as InquiryCategory)}>
              {(Object.keys(INQUIRY_CATEGORY_LABEL) as InquiryCategory[]).map((k) => <option key={k} value={k}>{INQUIRY_CATEGORY_LABEL[k]}</option>)}
            </Select>
          </Field>
          <Field label="제목" htmlFor="q-title" hint="2~100자" error={title && !titleOk ? '제목은 2~100자로 입력하세요' : undefined}>
            <Input id="q-title" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: SQLD 시험 과목 정보가 달라요" />
          </Field>
          <Field label="내용" htmlFor="q-content" hint={`${content.trim().length}/2000자 · 어떤 화면에서 무엇을 했는지 적어 주시면 빨리 확인할 수 있어요`} error={content && !contentOk ? '내용은 5~2000자로 입력하세요' : undefined}>
            <textarea id="q-content" rows={5} maxLength={2000} value={content} onChange={(e) => setContent(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-100 focus:outline-none" />
          </Field>
          <Button type="submit" loading={busy} disabled={!titleOk || !contentOk}><Send className="size-4" /> 문의 보내기</Button>
        </form>
      </Card>

      <section>
        <SectionTitle title="내 문의 내역" sub="본인이 작성한 문의만 보여요" />
        {data.inquiries.length === 0 ? (
          <EmptyState icon={<MessageSquareWarning className="size-6" />} title="아직 보낸 문의가 없어요" />
        ) : (
          <ul className="space-y-2">
            {data.inquiries.map((q) => (
              <li key={q.id} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={INQUIRY_STATUS_LABEL[q.status].tone}>{INQUIRY_STATUS_LABEL[q.status].label}</Badge>
                  <Badge tone="slate">{INQUIRY_CATEGORY_LABEL[q.category]}</Badge>
                  <span className="text-xs text-slate-400">{formatKoreanDate(toKstDate(q.created_at), false)} 작성</span>
                </div>
                <p className="mt-2 font-semibold text-slate-800">{q.title}</p>
                <p className="mt-1 text-sm whitespace-pre-wrap text-slate-600">{q.content}</p>
                {q.admin_note && <p className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-900"><b>관리자 답변</b> · {q.admin_note}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
