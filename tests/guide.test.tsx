// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {newGame} from "../src/engine";
import {guideMessage,LESSON_COUNT} from "../src/game/guide/guide";
import GuideDialogue from "../src/game/guide/GuideDialogue";
beforeEach(()=>{
  const values=new Map<string,string>();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value),
    removeItem:(key:string)=>values.delete(key),clear:()=>values.clear(),key:(i:number)=>[...values.keys()][i]??null,
    get length(){return values.size;},
  }});
});
afterEach(()=>cleanup());
describe("서린의 첫 안내",()=>{
  it("새 게임 처음에만 보이고, 건너뛰거나 끝내면 그 판에서는 다시 나오지 않는다",()=>{
    const game=newGame(78), onNavigate=vi.fn(), props={game,active:true,onNavigate};
    const {unmount,container}=render(<GuideDialogue {...props}/>);
    expect(screen.getByText(`처음 안내 1 / ${LESSON_COUNT}`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"다음"}));
    fireEvent.click(screen.getByRole("button",{name:"거점 내부 살펴보기"}));
    expect(onNavigate).toHaveBeenCalledWith("building");
    fireEvent.click(screen.getByRole("button",{name:"안내 건너뛰기"}));
    expect(container.querySelector(".guide-dialogue")).toBeNull();
    expect(screen.queryByRole("button",{name:"서린의 안내"})).toBeNull();
    unmount(); render(<GuideDialogue {...props}/>);
    expect(document.querySelector(".guide-dialogue")).toBeNull();
  });
  it("안내 기록이 없는 오래된 판과 옛 물어보기 상태의 판에서는 보이지 않는다",()=>{
    const old=newGame(83); old.hour=48;
    const a=render(<GuideDialogue game={old} active onNavigate={vi.fn()}/>);
    expect(a.container.querySelector(".guide-dialogue")).toBeNull(); a.unmount();
    const g=newGame(84);
    window.localStorage.setItem("ashen-city-guide-v1",JSON.stringify({campaign:g.campaignId,open:true,topic:"status",step:0}));
    const b=render(<GuideDialogue game={g} active onNavigate={vi.fn()}/>);
    expect(b.container.querySelector(".guide-dialogue")).toBeNull();
  });
  it("첫 안내는 지도 위 하단 대사창으로, 짚는 요소를 빛내고 지도를 움직이면 다음으로 넘어간다",()=>{
    vi.useFakeTimers();
    try {
      document.body.insertAdjacentHTML("beforeend",'<div class="city-foundation"><canvas id="map"></canvas></div><div class="world-stock">자원</div><nav class="world-dock"><button aria-current="page">지도</button><button>외교</button></nav>');
      const game=newGame(80), props={game,active:true,onNavigate:vi.fn()};
      const {container}=render(<GuideDialogue {...props}/>);
      expect(container.querySelector(".guide-dialogue--strip")).toBeTruthy();
      const portrait=screen.getByRole("img",{name:"서린"});
      expect(portrait.getAttribute("src")).toBe("/mascot/seorin/welcome.webp");
      expect(screen.getByLabelText("현재 안내").textContent).toBe("도시 둘러보기");
      const map=document.getElementById("map")!;
      fireEvent.pointerDown(map); fireEvent.pointerUp(map);
      act(()=>{vi.advanceTimersByTime(1000);});
      expect(screen.getByText("첫 쉘터 살펴보기")).toBeTruthy();
      expect(document.querySelector(".world-dock button[aria-current=page]")!.classList.contains("guide-spot")).toBe(true);
      fireEvent.click(screen.getByRole("button",{name:"다음"}));
      fireEvent.click(screen.getByRole("button",{name:"다음"}));
      expect(document.querySelector(".world-stock")!.classList.contains("guide-spot")).toBe(true);
      expect(document.querySelector(".world-dock button[aria-current=page]")!.classList.contains("guide-spot")).toBe(false);
      fireEvent.error(screen.getByRole("img",{name:"서린"}));
      expect(screen.getByRole("heading",{name:"주민과 자원의 균형"})).toBeTruthy();
      fireEvent.click(screen.getByRole("button",{name:"안내 건너뛰기"}));
      expect(container.querySelector(".guide-dialogue--strip")).toBeNull();
      expect(document.querySelector(".guide-spot")).toBeNull();
    } finally { vi.useRealTimers(); document.querySelectorAll(".city-foundation,.world-stock,.world-dock").forEach(e=>e.remove()); }
  });
  it("손가락 화면이면 첫 안내가 손가락 조작을 알려 준다",()=>{
    expect(guideMessage(0).text).toContain("휠");
    expect(guideMessage(0,true).text).toContain("두 손가락");
    expect(guideMessage(1,true).text).not.toContain("손가락");
  });
  it("대사는 한 글자씩 나오고, 누르면 바로 끝까지 보이며 화면 낭독용 전체 문장은 늘 있다",()=>{
    vi.useFakeTimers();
    try {
      const game=newGame(82), props={game,active:true,onNavigate:vi.fn()};
      const full=guideMessage(0).text;
      const {container}=render(<GuideDialogue {...props}/>);
      const typed=()=>container.querySelector(".guide-typed")!.textContent!;
      expect(container.querySelector(".guide-sr")!.textContent).toBe(full);
      act(()=>{vi.advanceTimersByTime(300);});
      expect(typed().length).toBeGreaterThan(0);
      expect(typed().length).toBeLessThan(full.length);
      fireEvent.click(container.querySelector(".guide-typed")!);
      expect(typed()).toBe(full);
      expect(container.querySelector(".guide-speech[data-typing]")).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it("다른 오버레이에서는 숨기고 손상된 UI 저장을 게임 저장과 분리한다",()=>{
    window.localStorage.setItem("ashen-city-guide-v1",'{broken');
    const game=newGame(79), props={game,onNavigate:vi.fn()};
    const {rerender}=render(<GuideDialogue {...props} active={false}/>);
    expect(screen.queryByRole("button",{name:"다음"})).toBeNull();
    rerender(<GuideDialogue {...props} active/>);
    expect(screen.getByRole("button",{name:"다음"})).toBeTruthy();
    expect(window.localStorage.getItem("ashen-city-v1")).toBeNull();
  });
});
