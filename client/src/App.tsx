import { Navigate, Route, Routes } from "react-router-dom";
import { CreatePage, HomePage, JoinPage, RecoverPage, RoomPage } from "./screens";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/create" element={<CreatePage />} />
      <Route path="/join/:code" element={<JoinPage />} />
      <Route path="/recover/:code" element={<RecoverPage />} />
      <Route path="/room/:code" element={<RoomPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
