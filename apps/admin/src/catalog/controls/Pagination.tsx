import { useState } from "react";
import { Pagination } from "@nyaapet/ui/admin/table";

export default function Example() {
  const [current, setCurrent] = useState(1);
  const [pageSize, setSize] = useState(10);
  return (
    <Pagination
      current={current}
      total={48}
      pageSize={pageSize}
      showSizeChanger
      pageSizeOptions={[10, 20, 50]}
      showTotal={(total, [from, to]) => `${from}–${to} / ${total} 条`}
      onChange={(page, size) => {
        setCurrent(size === pageSize ? page : 1);
        setSize(size);
      }}
    />
  );
}
