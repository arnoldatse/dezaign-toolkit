// A fetch that notes each request and answers what the test says.
export type Asked = { url: string; init: RequestInit | undefined };

export function recordingFetch(answer: (url: string) => Response) {
  const asked: Asked[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    return answer(url);
  };
  return { fetch, asked };
}
