import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResultTable } from "./ResultTable";

describe("ResultTable", () => {
  it("将长文本和复杂值限制为两行并允许弹窗查看", () => {
    const longText = "这是一段用于验证表格行高不会无限增长的中文内容。".repeat(8);
    render(
      <ResultTable
        rows={[
          {
            id: "1",
            text: longText,
            metadata: { nested: { values: Array.from({ length: 20 }, (_, i) => i) } }
          }
        ]}
      />
    );

    const previews = document.querySelectorAll(".bounded-cell-preview");
    expect(previews.length).toBeGreaterThanOrEqual(3);
    for (const preview of previews) {
      expect(preview).toHaveClass("bounded-cell-preview");
    }

    const expandButtons = screen.getAllByRole("button", { name: "展开" });
    expect(expandButtons).toHaveLength(2);
    fireEvent.click(expandButtons[1]!);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector("pre")).toHaveTextContent(longText);
  });

  it("以六位小数展示 Sigmoid 后的重排分数", () => {
    render(<ResultTable rows={[{ id: "1", rerankScore: 0.9935707123 }]} />);
    expect(screen.getByText("0.993571")).toBeInTheDocument();
  });
});
