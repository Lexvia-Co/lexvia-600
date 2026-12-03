"use client";

import { Captions, ChevronDown, CirclePlay } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import styles from "./home.module.css";

export function GuideFilm() {
  const [failed, setFailed] = useState(false);

  return (
    <Dialog onOpenChange={open => { if (open) setFailed(false); }}>
      <DialogTrigger asChild>
        <Button variant="coverOutline" size="lg" type="button">
          <CirclePlay aria-hidden="true" data-icon="inline-start" />
          观看流程短片 <span className={styles.duration}>00:27</span>
        </Button>
      </DialogTrigger>
      <DialogContent className={styles.filmDialog}>
        <DialogHeader>
          <DialogTitle>赴澳签证准备流程</DialogTitle>
          <DialogDescription>27 秒 · 普通话 · 简体中文字幕</DialogDescription>
        </DialogHeader>
        <video controls playsInline autoPlay preload="none" width="1280" height="720"
          src="/media/vber-guide.mp4" poster="/media/vber-guide.webp" aria-label="赴澳签证准备流程短片"
          aria-details="film-transcript" onError={() => setFailed(true)}>
          <track kind="captions" srcLang="zh-CN" label="简体中文" src="/media/vber-guide.zh-CN.vtt" default />
          你可以展开下方的文字稿阅读短片内容。
        </video>
        {failed && <p role="status">暂时无法播放短片，可以阅读下方文字稿。</p>}
        <details id="film-transcript" className={styles.transcript}>
          <summary><Captions aria-hidden="true" /> 视频文字稿 <ChevronDown aria-hidden="true" /></summary>
          <p>准备赴澳签证，从哪里开始？先在申请指南里选择年龄、出行人数和赴澳目的。例如，成年人独自旅行，可以选择个人账号。</p>
          <p>登录后，创建申请，填写行程。点「保存申请」，下次就能从「我的申请」继续。</p>
          <p>核对完毕，再到自己的移民局网上账号（<span lang="en">ImmiAccount</span>）填写正式申请，缴费递交。</p>
        </details>
      </DialogContent>
    </Dialog>
  );
}
