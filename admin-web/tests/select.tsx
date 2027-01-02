import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Select } from "../src/select";
import "../src/style.css";

function Fixture() {
  const [ready, load] = useState(false);
  const [locked, lock] = useState(false);
  return (
    <main>
      <section>
        <label>
          Bác sĩ
          <Select defaultValue="a" disabled={locked} aria-invalid={locked}>
            <option value="">Chọn bác sĩ</option>
            {ready && <option value="a">Bác sĩ A</option>}
            <option value="b">Bác sĩ B</option>
          </Select>
        </label>
        <button onClick={() => load(true)}>Tải</button>
        <button onClick={() => lock(!locked)}>Khóa</button>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
