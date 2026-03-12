// DOM 元素
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const imagePool = document.getElementById('imagePool');
const tierContents = document.querySelectorAll('.tier-content');

// 图片计数器
let imageCounter = 0;

// 上传区域点击事件
uploadArea.addEventListener('click', () => {
    fileInput.click();
});

// 文件选择处理
fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
});

// 上传区域拖拽事件
uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('drag-over');
});

uploadArea.addEventListener('dragleave', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    const files = e.dataTransfer.files;
    handleFiles(files);
});

// 处理上传的文件
function handleFiles(files) {
    Array.from(files).forEach(file => {
        if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = (e) => {
                createTierItem(e.target.result);
            };
            reader.readAsDataURL(file);
        }
    });
    // 清空 input 以便可以重复上传相同文件
    fileInput.value = '';
}

// 创建排名项目
function createTierItem(imageSrc, addToPool = true) {
    const item = document.createElement('div');
    item.className = 'tier-item';
    item.draggable = true;
    item.dataset.id = `item-${++imageCounter}`;
    
    const img = document.createElement('img');
    img.src = imageSrc;
    img.alt = '排名图片';
    
    // 点击查看原图
    img.addEventListener('click', (e) => {
        // 如果正在拖拽则不触发
        if (!item.classList.contains('dragging')) {
            e.stopPropagation();
            showPreview(imageSrc);
        }
    });
    
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-btn';
    deleteBtn.innerHTML = '×';
    deleteBtn.onclick = (e) => {
        e.stopPropagation();
        item.remove();
    };
    
    item.appendChild(img);
    item.appendChild(deleteBtn);
    
    // 添加拖拽事件
    addDragEvents(item);
    
    // 添加到图片池
    if (addToPool) {
        imagePool.appendChild(item);
    }
    
    return item;
}

// 图片预览功能
const previewModal = document.getElementById('previewModal');
const previewImage = document.getElementById('previewImage');

function showPreview(imageSrc) {
    previewImage.src = imageSrc;
    previewModal.classList.add('active');
}

function closePreviewModal() {
    previewModal.classList.remove('active');
    previewImage.src = '';
}

// 点击弹窗背景关闭预览
previewModal.addEventListener('click', (e) => {
    if (e.target === previewModal || e.target === previewModal.querySelector('.preview-modal-content')) {
        closePreviewModal();
    }
});

// ESC 键关闭预览
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closePreviewModal();
        closeShareModal();
    }
});

// 添加拖拽事件
function addDragEvents(item) {
    item.addEventListener('dragstart', (e) => {
        item.classList.add('dragging');
        e.dataTransfer.setData('text/plain', item.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
    });
    
    item.addEventListener('dragend', () => {
        item.classList.remove('dragging');
        document.querySelectorAll('.drag-over').forEach(el => {
            el.classList.remove('drag-over');
        });
    });
}

// 等级区域拖拽事件
tierContents.forEach(tierContent => {
    tierContent.addEventListener('dragover', (e) => {
        e.preventDefault();
        tierContent.classList.add('drag-over');
        e.dataTransfer.dropEffect = 'move';
    });
    
    tierContent.addEventListener('dragleave', (e) => {
        e.preventDefault();
        tierContent.classList.remove('drag-over');
    });
    
    tierContent.addEventListener('drop', (e) => {
        e.preventDefault();
        tierContent.classList.remove('drag-over');
        
        const itemId = e.dataTransfer.getData('text/plain');
        const item = document.querySelector(`[data-id="${itemId}"]`);
        
        if (item) {
            tierContent.appendChild(item);
        }
    });
});

// 图片池拖拽事件
imagePool.addEventListener('dragover', (e) => {
    e.preventDefault();
    imagePool.classList.add('drag-over');
    e.dataTransfer.dropEffect = 'move';
});

imagePool.addEventListener('dragleave', (e) => {
    e.preventDefault();
    imagePool.classList.remove('drag-over');
});

imagePool.addEventListener('drop', (e) => {
    e.preventDefault();
    imagePool.classList.remove('drag-over');
    
    const itemId = e.dataTransfer.getData('text/plain');
    const item = document.querySelector(`[data-id="${itemId}"]`);
    
    if (item) {
        imagePool.appendChild(item);
    }
});

// 清空所有
function clearAll() {
    if (confirm('确定要清空所有图片吗？')) {
        document.querySelectorAll('.tier-item').forEach(item => {
            item.remove();
        });
        imageCounter = 0;
    }
}

// 导出为图片
async function exportImage() {
    const tierList = document.querySelector('.tier-list');
    
    // 临时隐藏删除按钮
    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.style.display = 'none';
    });
    
    try {
        const canvas = await html2canvas(tierList, {
            backgroundColor: '#1a1a2e',
            scale: 2,
            useCORS: true,
            allowTaint: true
        });
        
        // 创建下载链接
        const link = document.createElement('a');
        link.download = `从夯到拉排名_${new Date().toLocaleDateString('zh-CN').replace(/\//g, '-')}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    } catch (error) {
        console.error('导出失败:', error);
        alert('导出失败，请重试');
    }
    
    // 恢复删除按钮
    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.style.display = '';
    });
}

// 阻止页面默认拖拽行为
document.addEventListener('dragover', (e) => {
    e.preventDefault();
});

document.addEventListener('drop', (e) => {
    e.preventDefault();
});

// 分享功能
const shareModal = document.getElementById('shareModal');
const shareLinkInput = document.getElementById('shareLink');

// 生成分享数据
function generateShareData() {
    const data = {
        pool: [],
        tiers: {}
    };
    
    // 收集图片池中的图片
    document.querySelectorAll('#imagePool .tier-item img').forEach(img => {
        data.pool.push(img.src);
    });
    
    // 收集各等级中的图片
    const tierNames = ['夯', '顶尖', '人上人', 'NPC', '拉'];
    tierNames.forEach(tierName => {
        data.tiers[tierName] = [];
        const tierContent = document.querySelector(`.tier-content[data-tier="${tierName}"]`);
        if (tierContent) {
            tierContent.querySelectorAll('.tier-item img').forEach(img => {
                data.tiers[tierName].push(img.src);
            });
        }
    });
    
    return data;
}

// 压缩分享数据
function compressShareData(data) {
    const jsonStr = JSON.stringify(data);
    // 使用 Base64 编码
    return btoa(encodeURIComponent(jsonStr));
}

// 解压分享数据
function decompressShareData(compressed) {
    try {
        const jsonStr = decodeURIComponent(atob(compressed));
        return JSON.parse(jsonStr);
    } catch (e) {
        console.error('解析分享数据失败:', e);
        return null;
    }
}

// 分享排名
function shareRanking() {
    const data = generateShareData();
    
    // 检查是否有图片
    const hasImages = data.pool.length > 0 || 
        Object.values(data.tiers).some(tier => tier.length > 0);
    
    if (!hasImages) {
        alert('请先上传并排列一些图片再分享！');
        return;
    }
    
    const compressed = compressShareData(data);
    const baseUrl = window.location.href.split('?')[0].split('#')[0];
    const shareUrl = `${baseUrl}?data=${compressed}`;
    
    shareLinkInput.value = shareUrl;
    shareModal.classList.add('active');
}

// 关闭分享弹窗
function closeShareModal() {
    shareModal.classList.remove('active');
}

// 复制分享链接
function copyShareLink() {
    shareLinkInput.select();
    shareLinkInput.setSelectionRange(0, 99999);
    
    try {
        navigator.clipboard.writeText(shareLinkInput.value).then(() => {
            showCopySuccess();
        }).catch(() => {
            // 降级到 execCommand
            document.execCommand('copy');
            showCopySuccess();
        });
    } catch (e) {
        document.execCommand('copy');
        showCopySuccess();
    }
}

// 显示复制成功提示
function showCopySuccess() {
    const btn = document.querySelector('.btn-copy');
    const originalText = btn.textContent;
    btn.textContent = '已复制!';
    btn.style.background = 'linear-gradient(135deg, #00b894, #00cec9)';
    
    setTimeout(() => {
        btn.textContent = originalText;
        btn.style.background = '';
    }, 2000);
}

// 点击弹窗外部关闭
shareModal.addEventListener('click', (e) => {
    if (e.target === shareModal) {
        closeShareModal();
    }
});

// 加载分享数据
function loadShareData() {
    const urlParams = new URLSearchParams(window.location.search);
    const dataParam = urlParams.get('data');
    
    if (dataParam) {
        const data = decompressShareData(dataParam);
        if (data) {
            // 加载图片池中的图片
            if (data.pool && data.pool.length > 0) {
                data.pool.forEach(src => {
                    createTierItem(src);
                });
            }
            
            // 加载各等级中的图片
            if (data.tiers) {
                Object.keys(data.tiers).forEach(tierName => {
                    const tierContent = document.querySelector(`.tier-content[data-tier="${tierName}"]`);
                    if (tierContent && data.tiers[tierName]) {
                        data.tiers[tierName].forEach(src => {
                            const item = createTierItem(src, false);
                            tierContent.appendChild(item);
                        });
                    }
                });
            }
            
            // 清除 URL 中的参数，避免刷新时重复加载
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }
}

// 页面加载时检查是否有分享数据
window.addEventListener('DOMContentLoaded', loadShareData);
