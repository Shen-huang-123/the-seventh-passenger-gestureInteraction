import test from "node:test";
import assert from "node:assert/strict";
import {cameraConstraints,desktopCameras} from "../public/gestures.mjs";

const phone={kind:"videoinput",deviceId:"phone",label:"荣耀WIN (Windows 虚拟摄像头)"};
const laptop={kind:"videoinput",deviceId:"pc",label:"Integrated Camera (04f2:b7b8)"};
const usb={kind:"videoinput",deviceId:"external",label:"USB Video Device"};
const media=(...devices)=>({enumerateDevices:async()=>devices});

test("桌面首次连接和重连都精确锁定内置摄像头",async()=>{
  for(const deviceId of ["pc","pc-reconnected"]){
    const config=await cameraConstraints(media(phone,usb,{...laptop,deviceId}),true);
    assert.deepEqual(config.video.deviceId,{exact:deviceId});
    assert.equal(config.audio,false);
    assert.equal(config.video.facingMode,undefined);
  }
});
test("电脑外接摄像头可用，无实体设备时不会打开默认流",async()=>{
  const config=await cameraConstraints(media(phone,usb),true);
  assert.equal(config.video.deviceId.exact,"external");
  await assert.rejects(cameraConstraints(media(phone,{...usb,label:"DroidCam Webcam"},{...laptop,kind:"audioinput"},{...usb,label:""}),true),{name:"DesktopCameraError"});
});
test("网页仍保留前置摄像头偏好，无需先获取设备列表",async()=>{
  const config=await cameraConstraints({},false);
  assert.equal(config.video.facingMode,"user");
  assert.equal(config.video.deviceId,undefined);
});

test("设置列表仅列出受支持的电脑摄像头，手动选择优先于内置设备",async()=>{
  const devices=[phone,usb,laptop,{...usb,label:"IR Camera (04f2:b7b9)"}];
  assert.deepEqual(desktopCameras(devices),[laptop,usb]);
  const config=await cameraConstraints(media(...devices),true,usb.deviceId);
  assert.deepEqual(config.video.deviceId,{exact:usb.deviceId});
});
test("指定设备断开或保存了手机 ID 时，不切换到其他摄像头",async()=>{
  for(const id of [usb.deviceId,phone.deviceId]){
    await assert.rejects(cameraConstraints(media(phone,laptop),true,id),{name:"DesktopCameraError"});
  }
  assert.equal((await cameraConstraints(media(phone,laptop),true,"")).video.deviceId.exact,"pc");
});
