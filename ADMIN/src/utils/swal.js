import Swal from 'sweetalert2';

// Base configuration with Tailwind CSS styling
const customSwal = Swal.mixin({
    customClass: {
        confirmButton: 'px-4 py-2 bg-[#FFC107] text-black font-bold rounded-xl hover:bg-[#ffca28] transition-colors ml-2 shadow-sm',
        cancelButton: 'px-4 py-2 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors mr-2',
        popup: 'rounded-2xl shadow-xl border border-gray-100'
    },
    buttonsStyling: false
});

const customSwalDanger = Swal.mixin({
    customClass: {
        confirmButton: 'px-4 py-2 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-colors ml-2 shadow-sm',
        cancelButton: 'px-4 py-2 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors mr-2',
        popup: 'rounded-2xl shadow-xl border border-gray-100'
    },
    buttonsStyling: false
});

const customSwalAction = Swal.mixin({
    customClass: {
        confirmButton: 'px-4 py-2 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#7e3cb0] transition-colors ml-2 shadow-sm',
        cancelButton: 'px-4 py-2 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors mr-2',
        popup: 'rounded-2xl shadow-xl border border-gray-100'
    },
    buttonsStyling: false
});

export const showAlert = {
    success: (title, html = '') => customSwal.fire({
        title, html, icon: 'success'
    }),
    error: (title, html = '') => customSwal.fire({
        title, html, icon: 'error'
    }),
    info: (title, html = '') => customSwal.fire({
        title, html, icon: 'info',
        customClass: {
            ...customSwal.customClass,
            confirmButton: 'px-4 py-2 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#7e3cb0] transition-colors ml-2 shadow-sm'
        }
    }),
    confirm: (title, html = '', confirmText = 'Ya, Lanjutkan') => customSwal.fire({
        title, html, icon: 'warning', showCancelButton: true, confirmButtonText: confirmText, cancelButtonText: 'Batal'
    }),
    confirmDanger: (title, html = '', confirmText = 'Ya, Hapus!') => customSwalDanger.fire({
        title, html, icon: 'warning', showCancelButton: true, confirmButtonText: confirmText, cancelButtonText: 'Batal'
    }),
    confirmAction: (title, html = '', confirmText = 'Ya, Lanjutkan') => customSwalAction.fire({
        title, html, icon: 'question', showCancelButton: true, confirmButtonText: confirmText, cancelButtonText: 'Batal'
    })
};
