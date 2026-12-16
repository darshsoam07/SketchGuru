import SketchGuruApp from "../../../components/sketchguru-app";
export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) { return <SketchGuruApp initialBoardId={(await params).id} />; }
