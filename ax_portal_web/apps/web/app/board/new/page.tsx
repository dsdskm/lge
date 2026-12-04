import { BoardEditor } from "../../../components/board-editor";
import { PageHeading } from "../../../components/page-heading";

export default function NewBoardPostPage() {
  return <><PageHeading title="글쓰기" description="글·이미지·영상을 공유하거나 나만 볼 수 있는 비공개 글을 작성하세요." /><BoardEditor /></>;
}
