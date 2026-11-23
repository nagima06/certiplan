import { ButtonLink, EmptyState } from '../components/ui'

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <EmptyState title="페이지를 찾을 수 없어요" description="주소가 바뀌었거나 삭제된 페이지입니다." action={<ButtonLink to="/home">홈으로</ButtonLink>} />
    </div>
  )
}
